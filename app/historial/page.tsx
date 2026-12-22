"use client";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { FacturaProcesada } from "@/lib/datos";
import { Tarjeta } from "../_c/ui";

export default function Historial() {
  const [lista, setLista] = useState<FacturaProcesada[] | null>(null);
  useEffect(() => {
    fetch("/api/historial").then((r) => r.json()).then((d) => setLista(d.historial ?? [])).catch(() => setLista([]));
  }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Facturas pasadas</h1>
      {lista && !lista.length && <p className="text-tinta-suave">Todavía no pasaste ninguna factura.</p>}
      {!!lista?.length && (
        <Tarjeta className="!p-0">
          <ul className="divide-y divide-borde">
            {lista.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-4">
                <span>
                  <span className="block font-bold">{h.proveedor} · {h.numero ?? "s/n"}</span>
                  <span className="text-sm text-tinta-suave">
                    Factura del {h.fechaFactura ?? "—"} · {h.articulos} artículos · pasada el {new Date(h.fecha).toLocaleDateString("es-AR")}
                  </span>
                </span>
                <a href={`/api/historial?id=${h.id}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl border-2 border-borde px-4 font-bold hover:border-acento">
                  <Download size={18} /> .xls
                </a>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
