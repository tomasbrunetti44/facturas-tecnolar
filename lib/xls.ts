// Genera el .xls (Excel 97-2003, BIFF8, hoja "Hoja1") para el Importador de Datos de Tecnolar.
// Dos formas: SheetJS (sirve en cualquier servidor) o LibreOffice (la que ya funcionó en el súper).
// Se elige con XLS_GENERADOR=sheetjs|libreoffice. Solo en el servidor.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as XLSX from "xlsx";
import type { FilaTecnolar } from "./tipos";

export function columnas(filas: FilaTecnolar[]): (keyof FilaTecnolar)[] {
  const conImpInt = filas.some((f) => f["IMP INT"] != null);
  return ["CODARTPROV", "DESCRIPCION", "PRECIOCOSTO", "B1", "TASAIVA", ...(conImpInt ? (["IMP INT"] as const) : []), "UXB"];
}

function matriz(filas: FilaTecnolar[]): (string | number)[][] {
  const cols = columnas(filas);
  return [cols, ...filas.map((f) => cols.map((c) => (c === "CODARTPROV" || c === "DESCRIPCION" ? String(f[c]) : Number(f[c] ?? 0))))];
}

export function xlsConSheetJS(filas: FilaTecnolar[]): Buffer {
  const hoja = XLSX.utils.aoa_to_sheet(matriz(filas));
  // El código del proveedor siempre como texto (respeta los ceros adelante).
  for (let i = 1; i <= filas.length; i++) {
    const celda = hoja[XLSX.utils.encode_cell({ r: i, c: 0 })];
    if (celda) {
      celda.t = "s";
      celda.v = String(celda.v);
      celda.z = "@";
    }
  }
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Hoja1");
  return XLSX.write(libro, { bookType: "biff8", type: "buffer" }) as Buffer;
}

const RUTAS_SOFFICE = [
  process.env.SOFFICE,
  "/Applications/LibreOffice.app/Contents/MacOS/soffice",
  "/opt/homebrew/bin/soffice",
  "/usr/local/bin/soffice",
  "/usr/bin/soffice",
];

export const rutaLibreOffice = () => RUTAS_SOFFICE.find((r): r is string => !!r && existsSync(r)) ?? null;

let anterior: Promise<unknown> = Promise.resolve();

// Hace un .xlsx con SheetJS y LibreOffice lo pasa a Excel 97.
export function xlsConLibreOffice(filas: FilaTecnolar[]): Promise<Buffer> {
  const tarea = anterior.catch(() => {}).then(async () => {
    const soffice = rutaLibreOffice();
    if (!soffice) throw new Error("Falta LibreOffice en la compu (brew install --cask libreoffice).");
    const hoja = XLSX.utils.aoa_to_sheet(matriz(filas));
    for (let i = 1; i <= filas.length; i++) {
      const celda = hoja[XLSX.utils.encode_cell({ r: i, c: 0 })];
      if (celda) celda.z = "@";
    }
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Hoja1");
    const xlsx = XLSX.write(libro, { bookType: "xlsx", type: "buffer" }) as Buffer;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "facturas-lo-"));
    try {
      await fs.writeFile(path.join(dir, "Hoja1.xlsx"), xlsx);
      const perfil = `file://${path.join(os.tmpdir(), "facturas-lo-perfil")}`;
      await promisify(execFile)(
        soffice,
        [`-env:UserInstallation=${perfil}`, "--headless", "--norestore", "--convert-to", "xls:MS Excel 97", "--outdir", path.join(dir, "salida"), path.join(dir, "Hoja1.xlsx")],
        { timeout: 90_000 },
      );
      return await fs.readFile(path.join(dir, "salida", "Hoja1.xls"));
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
  anterior = tarea;
  return tarea;
}

export async function generarXls(filas: FilaTecnolar[]): Promise<Buffer> {
  const xls = process.env.XLS_GENERADOR === "libreoffice" ? await xlsConLibreOffice(filas) : xlsConSheetJS(filas);
  // Un .xls de Excel 97 es un archivo OLE2: empieza con D0 CF 11 E0.
  if (xls.readUInt32BE(0) !== 0xd0cf11e0) throw new Error("No se pudo generar el .xls");
  return xls;
}

export function nombreArchivo(proveedor: string, numero: string | null, fecha: string | null): string {
  const limpio = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9-]+/g, "").toUpperCase();
  const m = fecha?.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  const iso = m ? `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : new Date().toISOString().slice(0, 10);
  return [limpio(proveedor) || "PROVEEDOR", numero ? limpio(numero.replace(/\s+/g, "-")) : null, iso].filter(Boolean).join("_") + ".xls";
}
