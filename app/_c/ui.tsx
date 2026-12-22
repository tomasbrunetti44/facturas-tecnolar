"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Boton({ variante = "primario", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "primario" | "secundario" | "opcion" | "fantasma" }) {
  const base = "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-5 text-base font-bold transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
  const estilos = {
    primario: "bg-acento text-white shadow-sm hover:bg-acento-fuerte",
    secundario: "border-2 border-borde bg-superficie text-tinta hover:border-acento",
    opcion: "w-full justify-start border-2 border-borde bg-superficie text-left text-tinta hover:border-acento hover:bg-acento-suave",
    fantasma: "min-h-11 text-tinta-suave hover:text-tinta",
  }[variante];
  return <button type="button" className={`${base} ${estilos} ${className}`} {...p} />;
}

export function Tarjeta({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-borde bg-superficie p-5 shadow-sm sm:p-7 ${className}`}>{children}</section>;
}

export function Aviso({ tipo, children }: { tipo: "ok" | "revisar" | "mal" | "info"; children: ReactNode }) {
  const e = {
    ok: "bg-ok-suave text-ok",
    revisar: "bg-revisar-suave text-revisar",
    mal: "bg-mal-suave text-mal",
    info: "bg-acento-suave text-acento-fuerte",
  }[tipo];
  return <div className={`rounded-2xl px-4 py-3 text-sm font-semibold ${e}`}>{children}</div>;
}

export function Opcion({ numero, children, onClick, elegida }: { numero: number; children: ReactNode; onClick: () => void; elegida?: boolean }) {
  return (
    <Boton variante="opcion" onClick={onClick} className={elegida ? "border-acento bg-acento-suave" : ""}>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-acento-suave text-sm text-acento-fuerte">{numero}</span>
      <span>{children}</span>
    </Boton>
  );
}
