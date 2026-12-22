// Lectura de la factura con Claude (visión + salida estructurada). El modelo SOLO copia lo impreso;
// todos los cálculos y controles los hace lib/calculos.ts y lib/control.ts. Solo en el servidor.
import Anthropic from "@anthropic-ai/sdk";
import { EsquemaFactura, type FacturaLeida } from "./tipos";

const MODELO = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const ESFUERZO = (process.env.ANTHROPIC_EFFORT || "medium") as "low" | "medium" | "high";

const SISTEMA = `Leés facturas, presupuestos y remitos de proveedores de un supermercado argentino, a partir de fotos o PDF escaneados (pueden ser varias páginas de un mismo comprobante, en cualquier orden).

Tu único trabajo es COPIAR lo que está impreso, con muchísimo cuidado. No calcules, no redondees, no completes nada: otro programa controla las cuentas.

Reglas:
- Juntá todas las filas de todas las páginas en una sola lista, en orden. Si una página dice "CONTINUACIÓN" o la que tiene los totales del pie, suele ser la última: ordenalas para que la tabla quede en orden.
- Copiá cada número exactamente como está impreso, con sus puntos, comas y signos (por ejemplo "9.992,60", "17.487,05-", "64375.51"). Leé los dígitos de a uno. Si un número está tapado, cortado, borroso o tachado y no estás seguro, devolvé null en ese campo y mencionalo en "notas": NUNCA lo inventes.
- Ignorá marcas a mano (tildes, rayas, números escritos con birome): copiá solo lo impreso.
- Mapeá cada columna de la factura al campo que corresponde:
  * Si hay una sola columna de cantidad (ej. "CANTIDAD" con "5 CJ"), va en "cantidad" (el número) y "unidad" (CJ, PZA, UN, BU...).
  * Si hay columnas separadas de BULTOS y UNIDADES, van en "bultos" y "unidades" (null las que están vacías) y "cantidad" queda null.
  * "P.UNITARIO" / "PRECIO UNIT" → precio_unitario. "PRECIO NETO" / importe bruto → precio_neto. "DESCUENTO" (importe) → descuento. "% BONIF." → bonif_pct. "SUBTOTAL" sin IVA → subtotal. "IVA" (importe) → iva. "I.INTERNOS" → imp_internos. La última columna de importe de la fila → total (en una factura con dos columnas "SUBTOTAL", la segunda, que incluye IVA, es el total).
- es_articulo = false para lo que no es mercadería: servicios administrativos, fletes, percepciones, envases/cascos, redondeos, leyendas como "VENTA POR CUENTA Y ORDEN DE...". Incluí esas filas igual (con sus importes), así el control de totales cierra.
- precio_ya_bonificado = true cuando el precio unitario impreso ya tiene descontada la bonificación de la fila (típico de presupuestos con columna "% BONIF." donde el total de la fila es cantidad × precio, y un ítem con 100% de bonificación aparece con precio 0,00). false cuando el descuento aparece como importe aparte que se resta del neto.
- discrimina_iva = true solo si el comprobante muestra el IVA por separado (columna de IVA o total de IVA en el pie).
- proveedor: quien EMITE el comprobante (no el cliente). Si no figura, null.
- Totales del pie: copiá los que existan. "percepciones": la suma de percepciones / ingresos brutos que aparezcan en el pie (si hay varias, ponelas separadas por " + ").

Respondé SOLO con un objeto JSON (sin texto antes ni después, sin \`\`\`), con esta forma exacta. Todos los valores de texto o null; no omitas claves:
{
  "proveedor": string|null, "cuit_proveedor": string|null, "numero": string|null, "fecha": string|null,
  "tipo_comprobante": string|null, "discrimina_iva": boolean, "precio_ya_bonificado": boolean,
  "columnas": [string], "iva_pct_columna": string|null,
  "filas": [{
    "es_articulo": boolean, "codigo": string, "descripcion": string,
    "cantidad": string|null, "unidad": string|null, "bultos": string|null, "unidades": string|null,
    "precio_unitario": string|null, "precio_neto": string|null, "descuento": string|null, "bonif_pct": string|null,
    "subtotal": string|null, "iva": string|null, "iva_pct": string|null, "imp_internos": string|null, "total": string|null
  }],
  "totales": { "neto": string|null, "descuento": string|null, "subtotal": string|null, "iva": string|null,
    "imp_internos": string|null, "percepciones": string|null, "total": string|null },
  "notas": string
}`;

let cliente: Anthropic | null = null;
const anthropic = () => (cliente ??= new Anthropic());

export interface Archivo {
  tipo: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  base64: string;
}

export async function leerFactura(archivos: Archivo[]): Promise<{ factura: FacturaLeida; modelo: string; tokens: { entrada: number; salida: number } }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta configurar la clave de Anthropic (ANTHROPIC_API_KEY).");
  const contenido: Anthropic.Messages.ContentBlockParam[] = archivos.map((a) =>
    a.tipo === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: a.base64 } }
      : { type: "image", source: { type: "base64", media_type: a.tipo, data: a.base64 } },
  );
  contenido.push({
    type: "text",
    text: `Son ${archivos.length} archivo(s) del mismo comprobante. Extraé todas las filas y los totales.`,
  });
  // Streaming: con respuestas largas (facturas de muchas filas) el SDK lo exige.
  const stream = anthropic().messages.stream({
    model: MODELO,
    max_tokens: 32000,
    system: SISTEMA,
    output_config: { effort: ESFUERZO },
    messages: [{ role: "user", content: contenido }],
  });
  const respuesta = await stream.finalMessage();
  if (respuesta.stop_reason === "refusal") throw new Error("El modelo no quiso procesar este archivo.");
  if (respuesta.stop_reason === "max_tokens") throw new Error("La factura es muy larga y la respuesta quedó cortada. Probá subiendo las hojas en tandas.");
  const texto = respuesta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const factura = interpretar(texto);
  return {
    factura,
    modelo: MODELO,
    tokens: { entrada: respuesta.usage.input_tokens, salida: respuesta.usage.output_tokens },
  };
}

// El modelo responde JSON en texto: lo recortamos, completamos claves faltantes y lo validamos.
function interpretar(texto: string): FacturaLeida {
  const ini = texto.indexOf("{");
  const fin = texto.lastIndexOf("}");
  if (ini < 0 || fin <= ini) throw new Error("No se pudo leer la factura (la respuesta no trajo datos).");
  let crudo: Record<string, unknown>;
  try {
    crudo = JSON.parse(texto.slice(ini, fin + 1));
  } catch {
    throw new Error("No se pudo leer la factura (la respuesta vino cortada o mal formada). Probá de nuevo.");
  }
  const s = (v: unknown) => (v == null || v === "" ? null : String(v));
  const filas = Array.isArray(crudo.filas) ? crudo.filas : [];
  const t = (crudo.totales ?? {}) as Record<string, unknown>;
  const normal = {
    proveedor: s(crudo.proveedor),
    cuit_proveedor: s(crudo.cuit_proveedor),
    numero: s(crudo.numero),
    fecha: s(crudo.fecha),
    tipo_comprobante: s(crudo.tipo_comprobante),
    discrimina_iva: Boolean(crudo.discrimina_iva),
    precio_ya_bonificado: Boolean(crudo.precio_ya_bonificado),
    columnas: Array.isArray(crudo.columnas) ? crudo.columnas.map(String) : [],
    iva_pct_columna: s(crudo.iva_pct_columna),
    filas: filas.map((f: Record<string, unknown>) => ({
      es_articulo: f.es_articulo !== false,
      codigo: String(f.codigo ?? ""),
      descripcion: String(f.descripcion ?? ""),
      cantidad: s(f.cantidad),
      unidad: s(f.unidad),
      bultos: s(f.bultos),
      unidades: s(f.unidades),
      precio_unitario: s(f.precio_unitario),
      precio_neto: s(f.precio_neto),
      descuento: s(f.descuento),
      bonif_pct: s(f.bonif_pct),
      subtotal: s(f.subtotal),
      iva: s(f.iva),
      iva_pct: s(f.iva_pct),
      imp_internos: s(f.imp_internos),
      total: s(f.total),
    })),
    totales: {
      neto: s(t.neto),
      descuento: s(t.descuento),
      subtotal: s(t.subtotal),
      iva: s(t.iva),
      imp_internos: s(t.imp_internos),
      percepciones: s(t.percepciones),
      total: s(t.total),
    },
    notas: String(crudo.notas ?? ""),
  };
  const r = EsquemaFactura.safeParse(normal);
  if (!r.success) throw new Error("No se pudo leer la factura con el formato esperado.");
  return r.data;
}
