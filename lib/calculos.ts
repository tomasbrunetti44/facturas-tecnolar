// Cálculos de la factura: de lo leído (texto) + las respuestas del usuario, a las filas para Tecnolar.
// Funciones puras: sirven en el navegador y en el servidor. Todos los números los calcula este código,
// nunca el modelo.
import { parsearNumero, redondear } from "./numeros";
import type { CampoNumerico, FacturaLeida, FilaLeida, FilaTecnolar, Respuestas } from "./tipos";

export const ALICUOTAS = [21, 10.5, 27] as const;

// Unidades por bulto a partir de la descripción: "X6" → 6, "4X6" → 24, "X 2" → 2, "12 X 1 KG" → 12.
export function uxbDeDescripcion(descripcion: string): number | null {
  const d = descripcion.toUpperCase().replace(/,/g, ".");
  // "4X6", "4 X 6" (pack de packs)
  const doble = d.match(/(?:^|[^\d.])(\d{1,2})\s*X\s*(\d{1,3})(?![\d.]|\s*(?:ML|CC|L|LT|LTS|G|GR|GRS|KG|K|MM|CM|M)\b)/);
  // "X6", "X 12", "X8" al final o seguido de algo que no es una medida
  const simple = [...d.matchAll(/X\s*(\d{1,3})(?![\d.]|\s*(?:ML|CC|L|LT|LTS|G|GR|GRS|KG|K|MM|CM|M)\b)/g)];
  if (doble) {
    const a = Number(doble[1]);
    const b = Number(doble[2]);
    // "12 X 1 KG": el segundo número es una medida → no es doble.
    if (a > 1 && b > 1) return a * b;
  }
  // "12 X 1 KG", "10 X 900 G": cantidad adelante y una medida después.
  const adelante = d.match(/(?:^|\s)(\d{1,3})\s*X\s*\d+(?:\.\d+)?\s*(?:ML|CC|L|LT|LTS|G|GR|GRS|KG|K)\b/);
  if (simple.length) {
    const n = Number(simple[simple.length - 1][1]);
    if (n >= 1 && n <= 200) return n;
  }
  if (adelante) return Number(adelante[1]);
  return null;
}

// ¿El precio unitario es por bulto (caja) o por unidad suelta?
const UNIDADES_BULTO = /^(CJ|CJA|CAJ|CAJA|BU|BUL|BULTO|PAQ|PACK|FAR|FARDO|DIS|DISPLAY)/i;

export interface Item {
  indice: number; // posición en factura.filas
  fila: FilaLeida;
  codigo: string;
  descripcion: string;
  esArticulo: boolean;
  motivoExcluido: string | null; // si no va al archivo
  // números leídos (con correcciones aplicadas)
  v: Record<CampoNumerico, number | null>;
  calculados: CampoNumerico[]; // completados por cuenta
  uxb: number | null;
  uxbOrigen: "descripcion" | "respuesta" | null;
  precioPorBulto: boolean;
  cantidadBultos: number | null; // en bultos si el precio es por bulto, si no en unidades
  bonifPct: number;
  ivaPct: number | null;
  ivaOrigen: "factura" | "respuesta" | "supuesto" | null;
  impIntPct: number | null;
  sinCargo: boolean;
  fila_tecnolar: FilaTecnolar | null;
}

const CAMPOS: CampoNumerico[] = [
  "cantidad",
  "bultos",
  "unidades",
  "precio_unitario",
  "precio_neto",
  "descuento",
  "bonif_pct",
  "subtotal",
  "iva",
  "imp_internos",
  "total",
];

export function limpiarCodigo(c: string): string {
  return c.trim().replace(/^[^0-9A-Za-z]+/, "").replace(/[\s.]/g, "");
}

function alicuotaCercana(pct: number): number | null {
  const a = ALICUOTAS.find((x) => Math.abs(x - pct) < 0.15);
  return a ?? null;
}

export function procesar(f: FacturaLeida, r: Respuestas): Item[] {
  const ivaColumna = parsearNumero(f.iva_pct_columna);
  return f.filas.map((fila, indice) => {
    const correccion = r.correcciones?.[indice] ?? {};
    const v = Object.fromEntries(
      CAMPOS.map((c) => [c, correccion[c] ?? parsearNumero(fila[c] as string | null)]),
    ) as Record<CampoNumerico, number | null>;
    // El descuento viene impreso como "17.487,05-": lo usamos en positivo.
    if (v.descuento != null) v.descuento = Math.abs(v.descuento);
    const codigo = limpiarCodigo(fila.codigo);
    const uxbDesc = uxbDeDescripcion(fila.descripcion);
    const uxbResp = r.uxb?.[codigo];
    const uxb = uxbResp ?? uxbDesc;
    const calculados: CampoNumerico[] = [];

    // Precio por bulto: facturas con columna BULTOS, o unidad de caja.
    const separaBultos = fila.bultos != null || fila.unidades != null;
    const precioPorBulto = separaBultos || (fila.unidad ? UNIDADES_BULTO.test(fila.unidad.trim()) : false) || (!fila.unidad && (uxb ?? 1) > 1);

    let cantidadBultos: number | null = null;
    if (separaBultos) {
      const b = v.bultos ?? 0;
      const u = v.unidades ?? 0;
      cantidadBultos = u ? (uxb ? b + u / uxb : null) : b;
    } else cantidadBultos = v.cantidad;

    // Completar lo que falta por cuenta (Tipo A): neto = cant × precio; subtotal = neto − descuento.
    if (!f.precio_ya_bonificado) {
      if (v.precio_neto == null && cantidadBultos != null && v.precio_unitario != null && (v.descuento != null || v.subtotal != null)) {
        v.precio_neto = redondear(cantidadBultos * v.precio_unitario, 2);
        calculados.push("precio_neto");
      }
    }

    let bonifPct = v.bonif_pct;
    if (bonifPct == null && v.descuento != null && v.precio_neto) bonifPct = redondear((v.descuento / v.precio_neto) * 100, 2);
    if (bonifPct == null) bonifPct = 0;

    // IVA de la fila
    let ivaPct: number | null = null;
    let ivaOrigen: Item["ivaOrigen"] = null;
    const respIva = r.iva?.[codigo];
    const ivaFila = parsearNumero(fila.iva_pct);
    if (respIva != null) {
      ivaPct = respIva === "nose" ? 21 : respIva;
      ivaOrigen = respIva === "nose" ? "supuesto" : "respuesta";
    } else if (ivaFila != null && alicuotaCercana(ivaFila)) {
      ivaPct = alicuotaCercana(ivaFila);
      ivaOrigen = "factura";
    } else if (v.iva != null && v.subtotal) {
      ivaPct = alicuotaCercana((v.iva / v.subtotal) * 100);
      ivaOrigen = ivaPct != null ? "factura" : null;
    } else if (v.iva == null && ivaColumna != null && alicuotaCercana(ivaColumna) && f.discrimina_iva) {
      ivaPct = alicuotaCercana(ivaColumna);
      ivaOrigen = "factura";
    }
    if (ivaPct == null && !f.discrimina_iva) {
      // Comprobantes sin IVA discriminado: 21 % salvo que el usuario diga otra cosa.
      ivaPct = 21;
      ivaOrigen = "supuesto";
    }

    const impIntPct = v.imp_internos != null && v.subtotal ? redondear((v.imp_internos / v.subtotal) * 100, 3) : v.imp_internos === 0 ? 0 : null;
    const sinCargo = bonifPct >= 100 || (v.precio_unitario === 0 && (v.total ?? 0) === 0);

    let motivoExcluido: string | null = null;
    if (!fila.es_articulo) motivoExcluido = "No es un artículo";
    else if (r.excluir?.[indice]) motivoExcluido = "Lo sacaste vos";
    else if (sinCargo) motivoExcluido = "Vino sin cargo (100% de bonificación): no se carga para no pisar el costo";

    return {
      indice,
      fila,
      codigo,
      descripcion: fila.descripcion.trim().toUpperCase(),
      esArticulo: fila.es_articulo,
      motivoExcluido,
      v,
      calculados,
      uxb,
      uxbOrigen: uxbResp != null ? "respuesta" : uxbDesc != null ? "descripcion" : null,
      precioPorBulto,
      cantidadBultos,
      bonifPct,
      ivaPct,
      ivaOrigen,
      impIntPct,
      sinCargo,
      fila_tecnolar: null,
    } satisfies Item;
  });
}

// Costo de lista por unidad, sin IVA y antes de bonificar.
export function precioCosto(item: Item, f: FacturaLeida, r: Respuestas): number | null {
  const pu = item.v.precio_unitario;
  if (pu == null) return null;
  let lista = pu;
  if (f.precio_ya_bonificado) {
    if (item.bonifPct >= 100) return null;
    lista = pu / (1 - (item.bonifPct ?? 0) / 100);
  }
  if (!f.discrimina_iva && r.incluyeIva === "si") lista = lista / (1 + (item.ivaPct ?? 21) / 100);
  if (item.precioPorBulto) {
    if (!item.uxb) return null;
    lista = lista / item.uxb;
  }
  return redondear(lista, 4);
}

export function filasTecnolar(items: Item[], f: FacturaLeida, r: Respuestas): FilaTecnolar[] {
  const conImpInt = tieneImpInt(f);
  const filas: FilaTecnolar[] = [];
  for (const it of items) {
    if (it.motivoExcluido) continue;
    const costo = precioCosto(it, f, r);
    if (costo == null || it.ivaPct == null) continue;
    filas.push({
      CODARTPROV: it.codigo,
      DESCRIPCION: it.descripcion,
      PRECIOCOSTO: costo,
      B1: redondear(it.bonifPct, 2),
      TASAIVA: it.ivaPct,
      "IMP INT": conImpInt ? (it.impIntPct ?? 0) : null,
      UXB: it.precioPorBulto ? (it.uxb ?? 1) : 1,
    });
  }
  return filas;
}

export function tieneImpInt(f: FacturaLeida): boolean {
  return f.filas.some((x) => x.imp_internos != null && x.imp_internos.trim() !== "") || parsearNumero(f.totales.imp_internos) != null;
}

// Costo por unidad que efectivamente se paga (sin IVA, ya bonificado): para mostrar.
export function costoQuePaga(fila: FilaTecnolar): number {
  return redondear(fila.PRECIOCOSTO * (1 - fila.B1 / 100), 2);
}
