import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Facturas a Tecnolar",
  description: "Sacale una foto a la factura del proveedor y bajá el Excel para Tecnolar.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#faf6f1" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-dvh">
        <header className="sticky top-0 z-20 border-b border-borde bg-fondo/90 backdrop-blur">
          <nav className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-acento text-white">F</span>
              Facturas a Tecnolar
            </Link>
            <div className="flex gap-1 text-sm font-semibold text-tinta-suave">
              <Link href="/historial" className="rounded-lg px-3 py-2 hover:bg-acento-suave">Historial</Link>
              <Link href="/proveedores" className="rounded-lg px-3 py-2 hover:bg-acento-suave">Proveedores</Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-3xl px-4 pb-24 pt-6">{children}</main>
      </body>
    </html>
  );
}
