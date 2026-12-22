// Control de la factura (por fila y de totales) y lista de preguntas pendientes, de a una.
import { filasTecnolar, precioCosto, procesar, tieneImpInt, type Item } from "./calculos";
import { parsearNumero, redondear } from "./numeros";
import type { FacturaLeida, FilaTecnolar, Respuestas } from "./tipos";

export interface Diferencia {
  regla: string; // explicación en criollo
  esperado: number;
  leido: number;
}

export interface ControlFila {
  item: Item;
  diferencias: Diferencia[];
}

const tolerancia = (cantidad: number | null) => Math.max(0.03, Math.abs(cantidad ?? 1) * 0.006);
const cerca = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol + 1e-9;

export function controlarFila(it: Item, f: FacturaLeida): Diferencia[] {
  const d: Diferencia[] = [];
  const { v } = it;
  const q = it.cantidadBultos;
  const tol = tolerancia(q);
  if (!it.esArticulo) return d;
  if (f.precio_ya_bonificado) {
    // Tipo B: cantidad (en bultos) × precio = total
    if (q != null && v.precio_unitario != null && v.total != null) {
      const e = q * v.precio_unitario;
      if (!cerca(e, v.total, tol)) d.push({ regla: "cantidad × precio unitario = total", esperado: redondear(e, 2), leido: v.total });
    }
    return d;
  }
  if (q != null && v.precio_unitario != null) {
    const destino = v.precio_neto ?? (v.descuento == null && v.subtotal == null ? v.total : null);
    if (destino != null) {
      const e = q * v.precio_unitario;
      if (!cerca(e, destino, tol)) d.push({ regla: "cantidad × precio unitario = precio neto", esperado: redondear(e, 2), leido: destino });
    }
  }
  if (v.precio_neto != null && v.subtotal != null) {
    const e = v.precio_neto - (v.descuento ?? 0);
    if (!cerca(e, v.subtotal, 0.03)) d.push({ regla: "precio neto − descuento = subtotal", esperado: redondear(e, 2), leido: v.subtotal });
  }
  if (v.subtotal != null && v.iva != null && it.ivaPct != null) {
    const e = (v.subtotal * it.ivaPct) / 100;
    if (!cerca(e, v.iva, 0.03)) d.push({ regla: `subtotal × ${it.ivaPct}% = IVA`, esperado: redondear(e, 2), leido: v.iva });
  }
  if (v.subtotal != null && v.iva != null && v.total != null) {
    const e = v.subtotal + v.iva + (v.imp_internos ?? 0);
    if (!cerca(e, v.total, 0.04)) d.push({ regla: "subtotal + IVA + imp. internos = total", esperado: redondear(e, 2), leido: v.total });
  }
  return d;
}

export interface ControlTotal {
  nombre: string;
  factura: number;
  suma: number;
  ok: boolean;
}

// Suma de las filas (artículos y no artículos, porque los servicios también suman en la factura)
// contra los totales del pie.
export function controlarTotales(items: Item[], f: FacturaLeida): ControlTotal[] {
  const t = f.totales;
  const suma = (k: keyof Item["v"]) => redondear(items.reduce((s, it) => s + (it.v[k] ?? 0), 0), 2);
  const res: ControlTotal[] = [];
  const agregar = (nombre: string, factura: string | null, s: number, tol = 0.1) => {
    const n = parsearNumero(factura);
    if (n == null) return;
    res.push({ nombre, factura: Math.abs(n), suma: s, ok: cerca(Math.abs(n), s, Math.max(tol, items.length * 0.02)) });
  };
  if (f.precio_ya_bonificado) {
    agregar("Total", t.total, suma("total"));
    return res;
  }
  agregar("Precio neto", t.neto, suma("precio_neto"));
  agregar("Descuento", t.descuento, suma("descuento"));
  agregar("Subtotal", t.subtotal, suma("subtotal"));
  agregar("IVA", t.iva, suma("iva"));
  agregar("Impuestos internos", t.imp_internos, suma("imp_internos"));
  // Total: con o sin percepciones (las percepciones no están en las filas).
  const total = parsearNumero(t.total);
  if (total != null) {
    const filas = suma("total");
    const perc = parsearNumero(t.percepciones) ?? 0;
    const okSin = cerca(Math.abs(total), filas, Math.max(0.1, items.length * 0.02));
    const okCon = cerca(Math.abs(total), redondear(filas + perc, 2), Math.max(0.1, items.length * 0.02));
    // Si no hay total por fila (solo neto/subtotal), no se puede comparar.
    if (filas > 0) res.push({ nombre: perc && !okSin ? "Total (con percepciones)" : "Total", factura: Math.abs(total), suma: okCon && !okSin ? redondear(filas + perc, 2) : filas, ok: okSin || okCon });
  }
  return res;
}

export type Pregunta =
  | { id: string; tipo: "fila"; indice: number; item: Item; diferencias: Diferencia[] }
  | { id: string; tipo: "proveedor"; sugerido: string | null }
  | { id: string; tipo: "incluyeIva" }
  | { id: string; tipo: "iva"; codigo: string; descripcion: string }
  | { id: string; tipo: "uxb"; codigo: string; descripcion: string }
  | { id: string; tipo: "totales"; totales: ControlTotal[] };

export interface Estado {
  items: Item[];
  controlFilas: ControlFila[];
  totales: ControlTotal[];
  preguntas: Pregunta[]; // pendientes, en el orden en que se hacen
  filas: FilaTecnolar[];
  supuestos: string[];
  excluidos: { codigo: string; descripcion: string; motivo: string }[];
  conImpInt: boolean;
  listo: boolean; // no hay pendientes y todo cierra
}

export function evaluar(f: FacturaLeida, r: Respuestas): Estado {
  const items = procesar(f, r);
  const controlFilas = items.map((item) => ({ item, diferencias: controlarFila(item, f) }));
  const totales = controlarTotales(items, f);
  const preguntas: Pregunta[] = [];
  if (!r.proveedor) preguntas.push({ id: "proveedor", tipo: "proveedor", sugerido: f.proveedor });

  for (const c of controlFilas) {
    if (c.diferencias.length && !r.aceptarDiferencia?.[c.item.indice] && !c.item.motivoExcluido) {
      preguntas.push({ id: `fila:${c.item.indice}`, tipo: "fila", indice: c.item.indice, item: c.item, diferencias: c.diferencias });
    }
  }
  if (!f.discrimina_iva && !r.incluyeIva) preguntas.push({ id: "incluyeIva", tipo: "incluyeIva" });
  const vistos = new Set<string>();
  for (const it of items) {
    if (it.motivoExcluido || vistos.has(it.codigo)) continue;
    vistos.add(it.codigo);
    if (it.ivaPct == null) preguntas.push({ id: `iva:${it.codigo}`, tipo: "iva", codigo: it.codigo, descripcion: it.descripcion });
    if (it.precioPorBulto && !it.uxb) preguntas.push({ id: `uxb:${it.codigo}`, tipo: "uxb", codigo: it.codigo, descripcion: it.descripcion });
  }

  const totalesMal = totales.filter((t) => !t.ok);
  // Los totales se preguntan al final: muchas veces se arreglan al corregir una fila.
  if (totalesMal.length && !preguntas.some((p) => p.tipo === "fila") && !r.aceptarTotales) {
    preguntas.push({ id: "totales", tipo: "totales", totales: totalesMal });
  }

  const supuestos: string[] = [];
  if (totalesMal.length && r.aceptarTotales) supuestos.push("Los totales de la factura no cierran con la suma de las filas y elegiste seguir igual.");
  if (!f.discrimina_iva) {
    if (r.incluyeIva === "nose") supuestos.push("Los precios se tomaron SIN IVA porque contestaste “No sé”.");
    if (r.incluyeIva === "si") supuestos.push("Los precios incluían IVA: se descontó para pasarlos sin IVA.");
    supuestos.push("La factura no discrimina IVA: los artículos van con 21% salvo los que indicaste.");
  }
  for (const it of items) {
    if (!it.motivoExcluido && it.ivaOrigen === "supuesto" && r.iva?.[it.codigo] === "nose") supuestos.push(`${it.descripcion}: IVA 21% (contestaste “No sé”).`);
    if (it.calculados.length) supuestos.push(`${it.descripcion}: ${it.calculados.join(", ")} calculado a partir del resto de la fila.`);
  }
  for (const c of controlFilas) {
    if (c.diferencias.length && r.aceptarDiferencia?.[c.item.indice]) supuestos.push(`${c.item.descripcion}: la fila no cierra y la dejaste así.`);
  }

  const excluidos = items
    .filter((it) => it.motivoExcluido)
    .map((it) => ({ codigo: it.codigo, descripcion: it.descripcion, motivo: it.motivoExcluido! }));
  for (const it of items) {
    if (!it.motivoExcluido && precioCosto(it, f, r) == null && it.uxb) excluidos.push({ codigo: it.codigo, descripcion: it.descripcion, motivo: "No tiene precio" });
  }

  const filas = filasTecnolar(items, f, r);
  const totalesOk = totalesMal.length === 0 || !!r.aceptarTotales;
  return {
    items,
    controlFilas,
    totales,
    preguntas,
    filas,
    supuestos,
    excluidos,
    conImpInt: tieneImpInt(f),
    listo: preguntas.length === 0 && totalesOk && filas.length > 0,
  };
}
