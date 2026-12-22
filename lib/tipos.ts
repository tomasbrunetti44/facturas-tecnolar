// Lo que lee el modelo de una factura: los valores tal como están impresos (texto), sin calcular nada.
import { z } from "zod/v4";

const texto = () => z.string().nullable();

export const EsquemaFila = z.object({
  es_articulo: z
    .boolean()
    .describe("false para lo que no es un producto: servicios administrativos, fletes, percepciones, envases, leyendas."),
  codigo: z.string().describe("Código del artículo en el proveedor, tal como está impreso (con ceros adelante)."),
  descripcion: z.string().describe("Descripción tal como está impresa."),
  cantidad: texto().describe("Cantidad cuando hay una sola columna de cantidad (ej. '5')."),
  unidad: texto().describe("Unidad de la cantidad tal como figura (ej. 'CJ', 'PZA', 'UN', 'BU'), o null."),
  bultos: texto().describe("Columna BULTOS cuando la factura separa bultos y unidades; null si está vacía o no existe."),
  unidades: texto().describe("Columna UNID/UNIDADES sueltas cuando la factura separa bultos y unidades; null si vacía."),
  precio_unitario: texto().describe("Precio unitario tal como está impreso."),
  precio_neto: texto().describe("Columna 'precio neto' / importe bruto antes del descuento, si existe."),
  descuento: texto().describe("Importe del descuento de la fila, si existe."),
  bonif_pct: texto().describe("Porcentaje de bonificación de la fila, si la factura lo muestra (ej. '35.00')."),
  subtotal: texto().describe("Subtotal de la fila sin IVA, si existe."),
  iva: texto().describe("Importe de IVA de la fila, si existe."),
  iva_pct: texto().describe("Alícuota de IVA de la fila si figura en la fila (ej. '21'), o null."),
  imp_internos: texto().describe("Importe de impuestos internos de la fila, si existe."),
  total: texto().describe("Total de la fila (la última columna de importe), si existe."),
});

export const EsquemaFactura = z.object({
  proveedor: texto().describe("Razón social o nombre del proveedor que emite la factura. null si no figura."),
  cuit_proveedor: texto(),
  numero: texto().describe("Número del comprobante, ej. '0606-09066327'."),
  fecha: texto().describe("Fecha del comprobante, dd/mm/aaaa."),
  tipo_comprobante: texto().describe("Ej. 'Factura A', 'Factura B', 'Presupuesto', 'Remito'."),
  discrimina_iva: z.boolean().describe("true si la factura muestra el IVA por separado (columna o total de IVA)."),
  precio_ya_bonificado: z
    .boolean()
    .describe(
      "true si el PRECIO UNITARIO impreso ya tiene aplicada la bonificación de la fila (por ejemplo, un ítem con 100% de bonificación tiene precio 0,00 y el total de la fila es cantidad × precio). false si el descuento se resta después.",
    ),
  columnas: z.array(z.string()).describe("Encabezados de las columnas de la tabla, en orden, tal como están impresos."),
  iva_pct_columna: texto().describe("Alícuota que figura en el encabezado de la columna de IVA (ej. '21' de 'IVA 21%'), o null."),
  filas: z.array(EsquemaFila).describe("Todas las filas de todas las páginas, en orden. Incluí también las que no son artículos."),
  totales: z.object({
    neto: texto(),
    descuento: texto(),
    subtotal: texto(),
    iva: texto(),
    imp_internos: texto(),
    percepciones: texto().describe("Suma de percepciones e ingresos brutos del pie, si hay."),
    total: texto().describe("Importe total de la factura."),
  }),
  notas: z.string().describe("Cualquier cosa rara que veas: números tapados, páginas cortadas, columnas que no entendés."),
});

export type FilaLeida = z.infer<typeof EsquemaFila>;
export type FacturaLeida = z.infer<typeof EsquemaFactura>;

// Lo que contesta el usuario (y lo que se recuerda del proveedor).
export interface Respuestas {
  proveedor?: string;
  incluyeIva?: "si" | "no" | "nose";
  uxb?: Record<string, number>; // por código
  iva?: Record<string, number | "nose">; // por código
  correcciones?: Record<string, Partial<Record<CampoNumerico, number>>>; // por índice de fila
  aceptarDiferencia?: Record<string, boolean>; // por índice de fila: "está bien así"
  excluir?: Record<string, boolean>; // por índice de fila
  aceptarTotales?: boolean; // los totales no cierran y el usuario decide seguir igual
}

export type CampoNumerico =
  | "cantidad"
  | "bultos"
  | "unidades"
  | "precio_unitario"
  | "precio_neto"
  | "descuento"
  | "bonif_pct"
  | "subtotal"
  | "iva"
  | "imp_internos"
  | "total";

export interface MemoriaProveedor {
  nombre: string; // como está en Tecnolar
  alias: string[]; // como aparece en las facturas
  incluyeIva?: "si" | "no";
  uxb: Record<string, number>;
  iva: Record<string, number>;
  actualizado: string;
}

export interface FilaTecnolar {
  CODARTPROV: string;
  DESCRIPCION: string;
  PRECIOCOSTO: number;
  B1: number;
  TASAIVA: number;
  "IMP INT": number | null;
  UXB: number;
}
