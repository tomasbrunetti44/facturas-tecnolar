// Lectura de la factura con Claude (visión + salida estructurada). El modelo SOLO copia lo impreso;
// todos los cálculos y controles los hace lib/calculos.ts y lib/control.ts. Solo en el servidor.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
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
- Totales del pie: copiá los que existan. "percepciones": la suma de percepciones / ingresos brutos que aparezcan en el pie (si hay varias, ponelas separadas por " + ").`;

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
    output_config: { effort: ESFUERZO, format: zodOutputFormat(EsquemaFactura) },
    messages: [{ role: "user", content: contenido }],
  });
  const respuesta = await stream.finalMessage();
  if (respuesta.stop_reason === "refusal") throw new Error("El modelo no quiso procesar este archivo.");
  if (respuesta.stop_reason === "max_tokens") throw new Error("La factura es muy larga y la respuesta quedó cortada. Probá subiendo las hojas en tandas.");
  const texto = respuesta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const resultado = EsquemaFactura.safeParse(JSON.parse(texto));
  if (!resultado.success) throw new Error("No se pudo leer la factura con el formato esperado.");
  const factura = resultado.data;
  return {
    factura,
    modelo: MODELO,
    tokens: { entrada: respuesta.usage.input_tokens, salida: respuesta.usage.output_tokens },
  };
}
