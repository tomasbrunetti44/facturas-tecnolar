import { NextResponse } from "next/server";
import { evaluar } from "@/lib/control";
import { recordar, registrar } from "@/lib/datos";
import type { FacturaLeida, Respuestas } from "@/lib/tipos";
import { generarXls, nombreArchivo } from "@/lib/xls";

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { factura, respuestas } = (await req.json()) as { factura: FacturaLeida; respuestas: Respuestas };
    // Se vuelve a calcular todo acá: no se confía en lo que manda el navegador.
    const e = evaluar(factura, respuestas);
    if (!e.listo) return NextResponse.json({ error: "Todavía hay preguntas sin contestar o números que no cierran." }, { status: 400 });
    const proveedor = respuestas.proveedor!;
    const xls = await generarXls(e.filas);
    const archivo = nombreArchivo(proveedor, factura.numero, factura.fecha);
    await recordar(proveedor, factura.proveedor, { incluyeIva: respuestas.incluyeIva, uxb: respuestas.uxb, iva: respuestas.iva });
    await registrar({ proveedor, numero: factura.numero, fechaFactura: factura.fecha, articulos: e.filas.length, archivo }, xls);
    return new NextResponse(new Uint8Array(xls), {
      headers: {
        "Content-Type": "application/vnd.ms-excel",
        "Content-Disposition": `attachment; filename="${archivo}"`,
        "X-Archivo": archivo,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: (e as Error).message || "No se pudo generar el archivo." }, { status: 500 });
  }
}
