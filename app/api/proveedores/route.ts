import { NextResponse } from "next/server";
import { borrarProveedor, buscarProveedor, guardarProveedor, proveedores, yaProcesada } from "@/lib/datos";
import type { MemoriaProveedor } from "@/lib/tipos";

// GET: lista. GET ?buscar=nombre: el que coincide (por nombre o alias). GET ?nombre=&numero=: si ya se procesó.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const buscar = u.searchParams.get("buscar");
  if (buscar != null) return NextResponse.json({ proveedor: await buscarProveedor(buscar) });
  const nombre = u.searchParams.get("nombre");
  if (nombre) return NextResponse.json({ procesada: await yaProcesada(nombre, u.searchParams.get("numero")) });
  return NextResponse.json({ proveedores: await proveedores() });
}

export async function PUT(req: Request) {
  const { proveedor, anterior } = (await req.json()) as { proveedor: MemoriaProveedor; anterior?: string };
  if (!proveedor?.nombre?.trim()) return NextResponse.json({ error: "Falta el nombre." }, { status: 400 });
  await guardarProveedor(proveedor, anterior);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const nombre = new URL(req.url).searchParams.get("nombre");
  if (nombre) await borrarProveedor(nombre);
  return NextResponse.json({ ok: true });
}
