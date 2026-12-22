import { NextResponse } from "next/server";
import { archivoHistorial, historial } from "@/lib/datos";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ historial: await historial() });
  const item = (await historial()).find((h) => h.id === id);
  const xls = await archivoHistorial(id);
  if (!item || !xls) return NextResponse.json({ error: "No está ese archivo." }, { status: 404 });
  return new NextResponse(new Uint8Array(xls), {
    headers: { "Content-Type": "application/vnd.ms-excel", "Content-Disposition": `attachment; filename="${item.archivo}"` },
  });
}
