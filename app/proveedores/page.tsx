"use client";
// Lo que la web recuerda de cada proveedor, para preguntar menos. Se puede corregir o borrar.
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { num } from "@/lib/numeros";
import type { MemoriaProveedor } from "@/lib/tipos";
import { Boton, Tarjeta } from "../_c/ui";

export default function Proveedores() {
  const [lista, setLista] = useState<MemoriaProveedor[] | null>(null);
  const cargar = () => fetch("/api/proveedores").then((r) => r.json()).then((d) => setLista(d.proveedores ?? [])).catch(() => setLista([]));
  useEffect(() => {
    cargar();
  }, []);
  async function guardar(p: MemoriaProveedor, anterior: string) {
    await fetch("/api/proveedores", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proveedor: p, anterior }) });
    cargar();
  }
  async function borrar(nombre: string) {
    if (!confirm(`¿Borrar todo lo guardado de ${nombre}?`)) return;
    await fetch(`/api/proveedores?nombre=${encodeURIComponent(nombre)}`, { method: "DELETE" });
    cargar();
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Proveedores</h1>
        <p className="mt-1 text-tinta-suave">Lo que la web recuerda de cada uno para no volver a preguntarlo. Se completa solo al pasar facturas.</p>
      </div>
      {lista && !lista.length && <p className="text-tinta-suave">Todavía no hay proveedores guardados.</p>}
      {lista?.map((p) => (
        <Tarjeta key={p.nombre} className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{p.nombre}</h2>
              {p.alias.length > 0 && <p className="text-sm text-tinta-suave">En las facturas aparece como: {p.alias.join(", ")}</p>}
            </div>
            <button type="button" aria-label="Borrar" onClick={() => borrar(p.nombre)} className="grid h-11 w-11 place-items-center rounded-xl text-mal hover:bg-mal-suave">
              <Trash2 size={18} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Sus precios (cuando no discrimina IVA):</span>
            {(["no", "si"] as const).map((v) => (
              <Boton key={v} variante="secundario" className={`!min-h-10 !rounded-xl !px-3 !text-sm ${p.incluyeIva === v ? "!border-acento bg-acento-suave" : ""}`} onClick={() => guardar({ ...p, incluyeIva: v }, p.nombre)}>
                {v === "si" ? "incluyen IVA" : "son sin IVA"}
              </Boton>
            ))}
          </div>
          {Object.keys(p.uxb).length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">Unidades por caja recordadas ({Object.keys(p.uxb).length})</summary>
              <ul className="numeros mt-2 grid grid-cols-2 gap-1 text-tinta-suave sm:grid-cols-3">
                {Object.entries(p.uxb).map(([c, n]) => (
                  <li key={c}>
                    Cód. {c}: {n}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {Object.keys(p.iva).length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">IVA recordado ({Object.keys(p.iva).length})</summary>
              <ul className="numeros mt-2 grid grid-cols-2 gap-1 text-tinta-suave sm:grid-cols-3">
                {Object.entries(p.iva).map(([c, n]) => (
                  <li key={c}>
                    Cód. {c}: {num(n, 1)}%
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Tarjeta>
      ))}
    </div>
  );
}
