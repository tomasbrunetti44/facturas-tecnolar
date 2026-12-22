// Uso: npm run probar-factura samples/archivo.pdf [otra-hoja.jpg ...]
// Lee la factura con Claude, corre el control y muestra el resultado (sin la web).
import fs from "node:fs";
import path from "node:path";
import { evaluar } from "../lib/control";
import { leerFactura, type Archivo } from "../lib/extraer";

for (const l of fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8").split("\n") : []) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const TIPOS: Record<string, Archivo["tipo"]> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

async function main() {
  const rutas = process.argv.slice(2);
  if (!rutas.length) throw new Error("Pasá la ruta de la factura: npm run probar-factura samples/factura.pdf");
  const archivos = rutas.map((r) => {
    const tipo = TIPOS[path.extname(r).toLowerCase()];
    if (!tipo) throw new Error(`Formato no soportado: ${r}`);
    return { tipo, base64: fs.readFileSync(r).toString("base64") };
  });
  const t0 = Date.now();
  const { factura, modelo, tokens } = await leerFactura(archivos);
  console.log(`Leído con ${modelo} en ${((Date.now() - t0) / 1000).toFixed(1)} s · tokens ${tokens.entrada} + ${tokens.salida}`);
  fs.mkdirSync("samples/lecturas", { recursive: true });
  const salida = `samples/lecturas/${path.basename(rutas[0])}.json`;
  fs.writeFileSync(salida, JSON.stringify(factura, null, 1));
  console.log(`Lectura cruda: ${salida}`);
  console.log(`${factura.proveedor ?? "(sin proveedor)"} · ${factura.tipo_comprobante} ${factura.numero} · ${factura.fecha} · ${factura.filas.length} filas`);
  if (factura.notas) console.log("Notas del modelo:", factura.notas);
  const e = evaluar(factura, {});
  const malas = e.controlFilas.filter((c) => c.diferencias.length);
  console.log(`\nFilas que no cierran: ${malas.length}`);
  for (const c of malas) for (const d of c.diferencias) console.log(`  ${c.item.codigo} ${c.item.descripcion}: ${d.regla} → leí ${d.leido}, da ${d.esperado}`);
  console.log("\nTotales:");
  for (const t of e.totales) console.log(`  ${t.ok ? "OK " : "MAL"} ${t.nombre}: factura ${t.factura} · suma ${t.suma}`);
  console.log("\nPreguntas pendientes:", e.preguntas.map((p) => p.id).join(", ") || "ninguna");
  console.log("\nPrimeras filas para Tecnolar:");
  console.table(e.filas.slice(0, 8));
}
main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
