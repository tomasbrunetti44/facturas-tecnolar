import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, firma } from "./lib/acceso";

export async function proxy(req: NextRequest) {
  const clave = process.env.APP_PASSWORD;
  if (!clave) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/entrar") || pathname.startsWith("/api/entrar")) return NextResponse.next();
  if (req.cookies.get(COOKIE)?.value === (await firma(clave))) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Falta la contraseña." }, { status: 401 });
  return NextResponse.redirect(new URL("/entrar", req.url));
}

export const config = { matcher: ["/((?!_next/|favicon|icon).*)"] };
