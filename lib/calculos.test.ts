import assert from "node:assert/strict";
import { test } from "node:test";
import { uxbDeDescripcion } from "./calculos";
import { evaluar } from "./control";
import { COCA_COLA, FAC_PRES } from "./fixtures";
import { parsearNumero } from "./numeros";
import type { FacturaLeida } from "./tipos";

test("números argentinos", () => {
  assert.equal(parsearNumero("9.992,60"), 9992.6);
  assert.equal(parsearNumero("17.487,05-"), -17487.05);
  assert.equal(parsearNumero("64375.51"), 64375.51);
  assert.equal(parsearNumero("$ 2.533.008,32"), 2533008.32);
  assert.equal(parsearNumero("1.576"), 1576);
  assert.equal(parsearNumero("35.00"), 35);
  assert.equal(parsearNumero(""), null);
});

test("unidades por bulto desde la descripción", () => {
  const casos: [string, number | null][] = [
    ["CC ZERO 600MLX6", 6],
    ["MILLER LATA 710 4X6", 24],
    ["CC PET 1.75X8", 8],
    ["BENEDICTINO BIDON 6L X 2", 2],
    ["SMART WATER PP 1,5LX6 SG", 6],
    ["SW591X6 S/G (6P)", 6],
    ["FANTA MISTERIO 473x6 26", 6],
    ["Pampa Brewing Dorada Pamp.473X", null],
    ["Pamp.Brew.Nitro Cream Stout473", null],
    ["DDL REP. 12 X 1 KG MILKAUT", 12],
    ["YOG DUR 10 X 900 G MILKAUT", 10],
    ["VILLAVICENCIO SG 500 X12", 12],
    ["SCHWPS POM. ZERO 1.5L X 8", 8],
  ];
  for (const [d, e] of casos) assert.equal(uxbDeDescripcion(d), e, d);
});

const fila = (e: ReturnType<typeof evaluar>, cod: string) => e.filas.find((f) => f.CODARTPROV === cod);

test("Coca-Cola: todas las filas y los totales cierran", () => {
  const e = evaluar(COCA_COLA, {});
  assert.deepEqual(e.controlFilas.filter((c) => c.diferencias.length).map((c) => c.item.codigo), []);
  assert.ok(e.totales.length >= 5);
  assert.ok(e.totales.every((t) => t.ok), JSON.stringify(e.totales));
  // Preguntas: proveedor y las 2 cajas con descripción cortada.
  assert.deepEqual(e.preguntas.map((p) => p.id).sort(), ["proveedor", "uxb:100361", "uxb:100364"].sort());
  assert.equal(e.conImpInt, true);
});

test("Coca-Cola: valores para Tecnolar", () => {
  const e = evaluar(COCA_COLA, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 } });
  assert.equal(e.listo, true);
  assert.equal(e.filas.length, 50);
  assert.deepEqual(fila(e, "48"), { CODARTPROV: "48", DESCRIPCION: "CC ZERO 600MLX6", PRECIOCOSTO: 1665.4333, B1: 35, TASAIVA: 21, "IMP INT": 8.696, UXB: 6 });
  assert.deepEqual(fila(e, "84733"), { CODARTPROV: "84733", DESCRIPCION: "BENEDICTINO BIDON 6L X 2", PRECIOCOSTO: 3515.305, B1: 40, TASAIVA: 21, "IMP INT": 4.167, UXB: 2 });
  assert.equal(fila(e, "2649")?.PRECIOCOSTO, 3662.41);
  assert.equal(fila(e, "2649")?.B1, 20);
  assert.equal(fila(e, "173776")?.["IMP INT"], 16.28);
  assert.equal(fila(e, "101462")?.["IMP INT"], 0);
  assert.equal(fila(e, "194900"), undefined); // servicios administrativos
});

test("FAC.PRES: control, sin cargo excluido y valores", () => {
  const e0 = evaluar(FAC_PRES, {});
  assert.ok(e0.totales.every((t) => t.ok), JSON.stringify(e0.totales));
  assert.deepEqual(e0.controlFilas.filter((c) => c.diferencias.length).map((c) => c.item.codigo), []);
  assert.deepEqual(e0.preguntas.map((p) => p.id), ["proveedor", "incluyeIva"]);
  const e = evaluar(FAC_PRES, { proveedor: "X", incluyeIva: "no" });
  assert.equal(e.listo, true);
  assert.equal(e.filas.length, 16);
  assert.equal(e.conImpInt, false);
  assert.deepEqual(fila(e, "023125"), { CODARTPROV: "023125", DESCRIPCION: "MILLER LATA 710 4X6", PRECIOCOSTO: 4126.6353, B1: 35, TASAIVA: 21, "IMP INT": null, UXB: 24 });
  assert.equal(fila(e, "195141")?.PRECIOCOSTO, 3769.2286);
  assert.equal(fila(e, "125834"), undefined);
  assert.ok(e.excluidos.some((x) => x.codigo === "125834"));
  // Con IVA incluido se divide por 1,21.
  const conIva = evaluar(FAC_PRES, { proveedor: "X", incluyeIva: "si" });
  assert.equal(fila(conIva, "023125")?.PRECIOCOSTO, 3410.4424);
});

test("detecta un dígito mal leído y pregunta", () => {
  const f: FacturaLeida = structuredClone(COCA_COLA);
  f.filas[0].precio_unitario = "9.932,60"; // 9 → 3
  const e = evaluar(f, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 } });
  const p = e.preguntas.find((x) => x.id === "fila:0");
  assert.ok(p);
  assert.equal(e.listo, false);
  // Al corregir, cierra.
  const ok = evaluar(f, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 }, correcciones: { 0: { precio_unitario: 9992.6 } } });
  assert.equal(ok.listo, true);
});

test("detecta una fila que falta (totales no cierran)", () => {
  const f: FacturaLeida = structuredClone(COCA_COLA);
  f.filas.splice(3, 1);
  const e = evaluar(f, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 } });
  assert.ok(e.totales.some((t) => !t.ok));
  assert.ok(e.preguntas.some((p) => p.tipo === "totales"));
  assert.equal(e.listo, false);
  assert.equal(evaluar(f, { proveedor: "COCA COLA", uxb: { "100361": 6, "100364": 6 }, aceptarTotales: true }).listo, true);
});
