import { NextResponse } from "next/server";
import { leerFactura, type Archivo } from "@/lib/extraer";

export const maxDuration = 300;

const TIPOS = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function POST(req: Request) {
  try {
    const { archivos } = (await req.json()) as { archivos: Archivo[] };
    if (!Array.isArray(archivos) || !archivos.length) return NextResponse.json({ error: "No llegó ningún archivo." }, { status: 400 });
    if (archivos.length > 12) return NextResponse.json({ error: "Son demasiadas hojas: subí como máximo 12." }, { status: 400 });
    if (archivos.some((a) => !TIPOS.has(a.tipo) || typeof a.base64 !== "string")) return NextResponse.json({ error: "Hay un archivo con un formato que no se puede leer." }, { status: 400 });
    const resultado = await leerFactura(archivos);
    return NextResponse.json(resultado);
  } catch (e) {
    console.error(e);
    const msj = (e as Error).message ?? "";
    const amigable = /401|x-api-key|authentication/i.test(msj)
      ? "La clave de Anthropic no funciona (vencida o mal copiada). Avisale a Tomás."
      : /credit|billing|balance/i.test(msj)
        ? "Se terminó el crédito de Anthropic. Avisale a Tomás."
        : msj || "No se pudo leer la factura.";
    return NextResponse.json({ error: amigable }, { status: 500 });
  }
}
