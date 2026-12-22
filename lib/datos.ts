// Datos guardados: lo que se aprendió de cada proveedor y el historial de facturas.
// Con SUPABASE_URL y SUPABASE_SERVICE_KEY configurados se guardan en Supabase (en internet);
// si no, en archivos JSON en la carpeta data/ (para usarla en la compu).
import fs from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { MemoriaProveedor } from "./tipos";

let sb: SupabaseClient | null | undefined;
function supabase(): SupabaseClient | null {
  if (sb === undefined) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY;
    sb = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  }
  return sb;
}

function fallo(e: { message: string } | null) {
  if (e) throw new Error(`No se pudo guardar/leer en Supabase: ${e.message}`);
}

const aFila = (p: MemoriaProveedor) => ({ nombre: p.nombre, alias: p.alias, incluye_iva: p.incluyeIva ?? null, uxb: p.uxb, iva: p.iva, actualizado: p.actualizado || new Date().toISOString() });
const deFila = (r: Record<string, unknown>): MemoriaProveedor => ({
  nombre: r.nombre as string,
  alias: (r.alias as string[]) ?? [],
  incluyeIva: (r.incluye_iva as "si" | "no" | null) ?? undefined,
  uxb: (r.uxb as Record<string, number>) ?? {},
  iva: (r.iva as Record<string, number>) ?? {},
  actualizado: r.actualizado as string,
});

const DIR = process.env.DIR_DATOS || path.join(process.cwd(), "data");

async function leer<T>(archivo: string, vacio: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(path.join(DIR, archivo), "utf8")) as T;
  } catch {
    return vacio;
  }
}

async function escribir(archivo: string, datos: unknown) {
  await fs.mkdir(DIR, { recursive: true });
  const destino = path.join(DIR, archivo);
  await fs.writeFile(destino + ".tmp", JSON.stringify(datos, null, 1));
  await fs.rename(destino + ".tmp", destino);
}

export const clave = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\b(S\.?\s*A\.?|S\.?\s*R\.?\s*L\.?|SRL|SA|SAS|DE|BUENOS AIRES)\b/g, "").replace(/[^A-Z0-9]/g, "");

export async function proveedores(): Promise<MemoriaProveedor[]> {
  const db = supabase();
  if (db) {
    const { data, error } = await db.from("proveedores").select("*").order("nombre");
    fallo(error);
    return (data ?? []).map(deFila);
  }
  return leer<MemoriaProveedor[]>("proveedores.json", []);
}

// Reemplaza la lista completa de proveedores.
async function escribirProveedores(lista: MemoriaProveedor[], borrados: string[] = []) {
  const db = supabase();
  if (db) {
    if (borrados.length) fallo((await db.from("proveedores").delete().in("nombre", borrados)).error);
    if (lista.length) fallo((await db.from("proveedores").upsert(lista.map(aFila))).error);
    return;
  }
  lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
  await escribir("proveedores.json", lista);
}

export async function buscarProveedor(nombre: string): Promise<MemoriaProveedor | null> {
  const k = clave(nombre);
  if (!k) return null;
  return (await proveedores()).find((p) => clave(p.nombre) === k || p.alias.some((a) => clave(a) === k)) ?? null;
}

// Guarda lo que se contestó en esta factura para no preguntarlo la próxima vez.
export async function recordar(
  nombre: string,
  alias: string | null,
  datos: { incluyeIva?: "si" | "no" | "nose"; uxb?: Record<string, number>; iva?: Record<string, number | "nose"> },
) {
  const lista = await proveedores();
  let p = lista.find((x) => clave(x.nombre) === clave(nombre));
  if (!p) {
    p = { nombre: nombre.trim(), alias: [], uxb: {}, iva: {}, actualizado: "" };
    lista.push(p);
  }
  if (alias && clave(alias) !== clave(p.nombre) && !p.alias.some((a) => clave(a) === clave(alias))) p.alias.push(alias.trim());
  if (datos.incluyeIva === "si" || datos.incluyeIva === "no") p.incluyeIva = datos.incluyeIva;
  Object.assign(p.uxb, datos.uxb ?? {});
  for (const [c, v] of Object.entries(datos.iva ?? {})) if (v !== "nose") p.iva[c] = v;
  p.actualizado = new Date().toISOString();
  await escribirProveedores(supabase() ? [p] : lista);
}

export async function guardarProveedor(p: MemoriaProveedor, nombreAnterior?: string) {
  const todos = await proveedores();
  const viejos = todos.filter((x) => clave(x.nombre) === clave(nombreAnterior ?? p.nombre) && x.nombre !== p.nombre).map((x) => x.nombre);
  const nuevo = { ...p, actualizado: new Date().toISOString() };
  if (supabase()) return escribirProveedores([nuevo], viejos);
  await escribirProveedores([...todos.filter((x) => clave(x.nombre) !== clave(nombreAnterior ?? p.nombre)), nuevo]);
}

export async function borrarProveedor(nombre: string) {
  const todos = await proveedores();
  const borrar = todos.filter((x) => clave(x.nombre) === clave(nombre)).map((x) => x.nombre);
  if (supabase()) return escribirProveedores([], borrar);
  await escribirProveedores(todos.filter((x) => clave(x.nombre) !== clave(nombre)));
}

export interface FacturaProcesada {
  id: string;
  fecha: string; // cuándo se procesó
  proveedor: string;
  numero: string | null;
  fechaFactura: string | null;
  articulos: number;
  archivo: string; // nombre del .xls
}

export async function historial(): Promise<FacturaProcesada[]> {
  const db = supabase();
  if (db) {
    const { data, error } = await db.from("historial").select("id, fecha, proveedor, numero, fecha_factura, articulos, archivo").order("fecha", { ascending: false }).limit(500);
    fallo(error);
    return (data ?? []).map((r) => ({ id: r.id, fecha: r.fecha, proveedor: r.proveedor, numero: r.numero, fechaFactura: r.fecha_factura, articulos: r.articulos, archivo: r.archivo }));
  }
  return leer<FacturaProcesada[]>("historial.json", []);
}

export async function registrar(f: Omit<FacturaProcesada, "id" | "fecha">, xls: Buffer): Promise<FacturaProcesada> {
  const item: FacturaProcesada = { ...f, id: `${Date.now()}`, fecha: new Date().toISOString() };
  const db = supabase();
  if (db) {
    fallo((await db.from("historial").insert({ id: item.id, fecha: item.fecha, proveedor: item.proveedor, numero: item.numero, fecha_factura: item.fechaFactura, articulos: item.articulos, archivo: item.archivo, xls_base64: xls.toString("base64") })).error);
    return item;
  }
  const lista = await historial();
  lista.unshift(item);
  await fs.mkdir(path.join(DIR, "xls"), { recursive: true });
  await fs.writeFile(path.join(DIR, "xls", `${item.id}.xls`), xls);
  await escribir("historial.json", lista);
  return item;
}

export async function archivoHistorial(id: string): Promise<Buffer | null> {
  if (!/^\d+$/.test(id)) return null;
  const db = supabase();
  if (db) {
    const { data } = await db.from("historial").select("xls_base64").eq("id", id).maybeSingle();
    return data ? Buffer.from(data.xls_base64 as string, "base64") : null;
  }
  return fs.readFile(path.join(DIR, "xls", `${id}.xls`)).catch(() => null);
}

export async function yaProcesada(proveedor: string, numero: string | null): Promise<FacturaProcesada | null> {
  if (!numero) return null;
  const n = numero.replace(/\D/g, "");
  return (await historial()).find((h) => clave(h.proveedor) === clave(proveedor) && h.numero?.replace(/\D/g, "") === n) ?? null;
}
