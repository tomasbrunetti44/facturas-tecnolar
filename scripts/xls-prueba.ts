// Genera el .xls de la factura de Coca-Cola de dos formas (SheetJS y LibreOffice) para probar
// cuál acepta el Importador de Datos de Tecnolar.
import fs from "node:fs";
import * as XLSX from "xlsx";
import { evaluar } from "../lib/control";
import { COCA_COLA } from "../lib/fixtures";
import { xlsConLibreOffice, xlsConSheetJS } from "../lib/xls";

async function main() {
const e = evaluar(COCA_COLA, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 } });
fs.mkdirSync("samples/prueba-xls", { recursive: true });
const a = xlsConSheetJS(e.filas);
fs.writeFileSync("samples/prueba-xls/PRUEBA_A_sheetjs.xls", a);
console.log("A (SheetJS):", a.length, "bytes");
try {
  const b = await xlsConLibreOffice(e.filas);
  fs.writeFileSync("samples/prueba-xls/PRUEBA_B_libreoffice.xls", b);
  console.log("B (LibreOffice):", b.length, "bytes");
} catch (err) {
  console.log("B (LibreOffice): no se pudo —", (err as Error).message);
}
for (const f of fs.readdirSync("samples/prueba-xls")) {
  const wb = XLSX.read(fs.readFileSync(`samples/prueba-xls/${f}`));
  const filas = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  console.log(f, "hoja:", wb.SheetNames.join(","), "filas:", filas.length - 1, filas[1]);
}
}
main();
