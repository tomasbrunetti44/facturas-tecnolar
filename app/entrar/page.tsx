"use client";
import { useState } from "react";
import { Aviso, Boton, Tarjeta } from "../_c/ui";

export default function Entrar() {
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Tarjeta className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-extrabold">Entrar</h1>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await fetch("/api/entrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave }) });
          if (r.ok) location.href = "/";
          else setError("La contraseña no es correcta.");
        }}
      >
        <input type="password" autoFocus value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Contraseña" className="min-h-14 w-full rounded-2xl border-2 border-borde bg-white px-4 text-base outline-none focus:border-acento" />
        {error && <Aviso tipo="mal">{error}</Aviso>}
        <Boton type="submit" className="w-full">Entrar</Boton>
      </form>
    </Tarjeta>
  );
}
