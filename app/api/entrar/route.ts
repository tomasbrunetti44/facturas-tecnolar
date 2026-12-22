import { NextResponse } from "next/server";
import { COOKIE, firma } from "@/lib/acceso";

export async function POST(req: Request) {
  const { clave } = (await req.json()) as { clave?: string };
  const esperada = process.env.APP_PASSWORD;
  if (!esperada || clave !== esperada) return NextResponse.json({ error: "Contraseña incorrecta." }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await firma(esperada), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 90, path: "/" });
  return res;
}
