"use client";
// El asistente: subir la factura → leerla → preguntas de a una → revisión → descargar el .xls.
import { ArrowLeft, Camera, Check, Download, FileUp, Loader2, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { costoQuePaga } from "@/lib/calculos";
import { evaluar, type Pregunta } from "@/lib/control";
import { num, pesos } from "@/lib/numeros";
import type { CampoNumerico, FacturaLeida, MemoriaProveedor, Respuestas } from "@/lib/tipos";
import { Aviso, Boton, Opcion, Tarjeta } from "./ui";

type Paso = "subir" | "leyendo" | "preguntas" | "revision" | "listo";
interface Hoja {
  nombre: string;
  tipo: "image/jpeg" | "application/pdf";
  base64: string;
  vista: string | null; // data URL para la miniatura
}
interface Guardado {
  paso: Paso;
  factura: FacturaLeida | null;
  respuestas: Respuestas;
  pila: Respuestas[];
  archivo: string | null;
}

const CLAVE_LOCAL = "facturas-tecnolar:estado";
const VACIO: Guardado = { paso: "subir", factura: null, respuestas: {}, pila: [], archivo: null };

// Achica la foto en el celular antes de mandarla (lado máximo 2000 px, JPEG).
async function prepararImagen(file: File): Promise<Hoja> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`No se pudo abrir “${file.name}”. Si es una foto HEIC, sacala de nuevo desde el botón “Sacar foto” o pasala a JPG.`);
  }
  const escala = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.86);
  return { nombre: file.name, tipo: "image/jpeg", base64: url.split(",")[1], vista: url };
}

async function prepararPdf(file: File): Promise<Hoja> {
  if (file.size > 20 * 1024 * 1024) throw new Error(`“${file.name}” es muy pesado (más de 20 MB).`);
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { nombre: file.name, tipo: "application/pdf", base64: btoa(bin), vista: null };
}

export default function Asistente() {
  const [g, setG] = useState<Guardado>(VACIO);
  const [hojas, setHojas] = useState<Hoja[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null); // "Listo, ..." después de contestar
  const [procesada, setProcesada] = useState<{ fecha: string; archivo: string } | null>(null);

  // Recordar el progreso en este navegador (si se cierra la página, sigue donde estaba).
  useEffect(() => {
    try {
      const s = localStorage.getItem(CLAVE_LOCAL);
      if (s) {
        const v = JSON.parse(s) as Guardado;
        setG(v.paso === "leyendo" ? VACIO : v);
      }
    } catch {}
    setCargado(true);
  }, []);
  useEffect(() => {
    if (!cargado) return;
    try {
      localStorage.setItem(CLAVE_LOCAL, JSON.stringify(g));
    } catch {}
  }, [g, cargado]);

  const estado = useMemo(() => (g.factura ? evaluar(g.factura, g.respuestas) : null), [g.factura, g.respuestas]);

  // Avisar si esta factura ya se pasó antes.
  useEffect(() => {
    const p = g.respuestas.proveedor;
    if (!p || !g.factura?.numero) return setProcesada(null);
    fetch(`/api/proveedores?nombre=${encodeURIComponent(p)}&numero=${encodeURIComponent(g.factura.numero)}`)
      .then((r) => r.json())
      .then((d) => setProcesada(d.procesada ?? null))
      .catch(() => {});
  }, [g.respuestas.proveedor, g.factura?.numero]);

  function responder(cambio: Partial<Respuestas>, texto?: string) {
    setG((v) => ({ ...v, pila: [...v.pila, v.respuestas], respuestas: { ...v.respuestas, ...cambio } }));
    setMensaje(texto ?? null);
  }
  function deshacer() {
    setG((v) => (v.pila.length ? { ...v, respuestas: v.pila[v.pila.length - 1], pila: v.pila.slice(0, -1), paso: "preguntas" } : v));
    setMensaje(null);
  }
  function empezarDeNuevo() {
    if (g.factura && !confirm("¿Empezar de nuevo? Se pierde lo que cargaste de esta factura.")) return;
    setG(VACIO);
    setHojas([]);
    setError(null);
    setMensaje(null);
  }

  async function agregar(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    try {
      const nuevas: Hoja[] = [];
      for (const f of Array.from(files)) {
        if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) nuevas.push(await prepararPdf(f));
        else nuevas.push(await prepararImagen(f));
      }
      setHojas((h) => [...h, ...nuevas]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function leer() {
    setError(null);
    setG((v) => ({ ...v, paso: "leyendo" }));
    try {
      const r = await fetch("/api/leer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivos: hojas.map((h) => ({ tipo: h.tipo, base64: h.base64 })) }),
      });
      const d = await r.json().catch(() => ({ error: "El servidor no respondió bien." }));
      if (!r.ok) throw new Error(d.error);
      const factura = d.factura as FacturaLeida;
      // Si el proveedor ya es conocido, cargamos lo que sabemos de él.
      let respuestas: Respuestas = {};
      if (factura.proveedor) {
        const m = await fetch(`/api/proveedores?buscar=${encodeURIComponent(factura.proveedor)}`).then((x) => x.json()).catch(() => null);
        if (m?.proveedor) respuestas = conMemoria({}, m.proveedor as MemoriaProveedor);
      }
      setG({ paso: "preguntas", factura, respuestas, pila: [], archivo: null });
    } catch (e) {
      setError((e as Error).message);
      setG((v) => ({ ...v, paso: "subir" }));
    }
  }

  async function descargar() {
    setError(null);
    try {
      const r = await fetch("/api/xls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factura: g.factura, respuestas: g.respuestas }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "No se pudo generar el archivo.");
      const archivo = r.headers.get("X-Archivo") ?? "tecnolar.xls";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = archivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setG((v) => ({ ...v, paso: "listo", archivo }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!cargado) return null;

  // ---------- Paso 1: subir ----------
  if (g.paso === "subir" || g.paso === "leyendo") {
    const leyendo = g.paso === "leyendo";
    return (
      <div className="space-y-5">
        <Encabezado paso={1} titulo="Subí la factura" bajada="Sacale una foto o subí el PDF. Si tiene varias hojas, agregalas todas." />
        <Tarjeta>
          {leyendo ? (
            <Leyendo />
          ) : (
            <div className="space-y-4">
              <SubirBotones onArchivos={agregar} hayHojas={hojas.length > 0} />
              {hojas.length > 0 && (
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {hojas.map((h, i) => (
                    <li key={i} className="relative overflow-hidden rounded-2xl border border-borde bg-fondo">
                      {h.vista ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={h.vista} alt={`Hoja ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                      ) : (
                        <div className="grid aspect-[3/4] place-items-center p-2 text-center text-xs font-semibold text-tinta-suave">PDF<br />{h.nombre}</div>
                      )}
                      <span className="absolute left-2 top-2 rounded-full bg-tinta/80 px-2 py-0.5 text-xs font-bold text-white">Hoja {i + 1}</span>
                      <button type="button" aria-label="Sacar hoja" onClick={() => setHojas((x) => x.filter((_, j) => j !== i))} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-mal shadow">
                        <X size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-tinta-suave">Para que salga bien: de frente, con buena luz, sin flash y que entre la hoja entera.</p>
              {error && <Aviso tipo="mal">{error}</Aviso>}
              <Boton className="w-full" disabled={!hojas.length} onClick={leer}>
                Leer la factura
              </Boton>
            </div>
          )}
        </Tarjeta>
      </div>
    );
  }

  if (!g.factura || !estado) return null;
  const f = g.factura;
  const pendiente = estado.preguntas[0];
  const respondidas = g.pila.length;
  const total = respondidas + estado.preguntas.length;

  const cabecera = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-superficie px-4 py-3 text-sm shadow-sm ring-1 ring-borde">
      <span className="font-semibold">
        {g.respuestas.proveedor ?? f.proveedor ?? "Proveedor sin nombre"} · {f.numero ?? "s/n"} · {f.fecha ?? ""}
      </span>
      <span className="text-tinta-suave">{estado.items.filter((i) => !i.motivoExcluido).length} artículos</span>
    </div>
  );

  // ---------- Paso 4: preguntas de a una ----------
  if (g.paso === "preguntas" && pendiente) {
    return (
      <div className="space-y-4">
        <Encabezado paso={2} titulo="Completemos lo que falta" bajada={`Pregunta ${respondidas + 1} de ${total}`} />
        <div className="h-2 overflow-hidden rounded-full bg-borde">
          <div className="h-full rounded-full bg-acento transition-all" style={{ width: `${(respondidas / Math.max(1, total)) * 100}%` }} />
        </div>
        {cabecera}
        {respondidas === 0 && <ResumenLectura estado={estado} f={f} />}
        {mensaje && <Aviso tipo="ok">✓ {mensaje}</Aviso>}
        <PreguntaVista key={pendiente.id} p={pendiente} f={f} respuestas={g.respuestas} responder={responder} />
        <div className="flex items-center justify-between">
          <Boton variante="fantasma" onClick={deshacer} disabled={!g.pila.length}>
            <ArrowLeft size={18} /> Volver
          </Boton>
          <Boton variante="fantasma" onClick={empezarDeNuevo}>
            <RotateCcw size={16} /> Empezar de nuevo
          </Boton>
        </div>
      </div>
    );
  }

  // ---------- Paso 6: listo ----------
  if (g.paso === "listo") {
    return (
      <div className="space-y-5">
        <Encabezado paso={4} titulo="¡Listo! Ya bajó el archivo" bajada={g.archivo ?? ""} />
        <Tarjeta className="space-y-4">
          <Aviso tipo="ok">Se descargó {g.archivo}. Buscalo en Descargas.</Aviso>
          <Boton variante="secundario" className="w-full" onClick={descargar}>
            <Download size={18} /> Bajarlo de nuevo
          </Boton>
          <ComoImportar proveedor={g.respuestas.proveedor ?? ""} />
          <Boton className="w-full" onClick={empezarDeNuevo}>
            <Plus size={18} /> Pasar otra factura
          </Boton>
        </Tarjeta>
      </div>
    );
  }

  // ---------- Paso 5: revisión ----------
  return (
    <div className="space-y-4">
      <Encabezado paso={3} titulo="Revisá y generá el archivo" bajada="Si algo no está bien, tocalo para cambiarlo." />
      {cabecera}
      {procesada && (
        <Aviso tipo="revisar">
          Ojo: esta factura ya se pasó el {new Date(procesada.fecha).toLocaleDateString("es-AR")} ({procesada.archivo}). Si la cargás de nuevo en Tecnolar no pasa nada grave, pero fijate que no sea un error.
        </Aviso>
      )}
      <ControlTotales estado={estado} />
      <Tarjeta className="!p-0">
        <ul className="divide-y divide-borde">
          {estado.filas.map((fila) => {
            const item = estado.items.find((i) => i.codigo === fila.CODARTPROV && !i.motivoExcluido)!;
            return <FilaRevision key={fila.CODARTPROV + item?.indice} fila={fila} item={item} respuestas={g.respuestas} responder={responder} />;
          })}
        </ul>
      </Tarjeta>
      {estado.excluidos.length > 0 && (
        <Tarjeta>
          <h3 className="mb-2 font-bold">No van al archivo</h3>
          <ul className="space-y-1 text-sm text-tinta-suave">
            {estado.excluidos.map((x, i) => (
              <li key={i}>
                <b className="text-tinta">{x.descripcion}</b> — {x.motivo}
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
      {estado.supuestos.length > 0 && (
        <Tarjeta>
          <h3 className="mb-2 font-bold">Supuestos</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-tinta-suave">
            {estado.supuestos.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </Tarjeta>
      )}
      {error && <Aviso tipo="mal">{error}</Aviso>}
      <div className="sticky bottom-4 z-10 space-y-2">
        <Boton className="w-full shadow-lg" disabled={!estado.listo} onClick={descargar}>
          <Download size={20} /> Generar archivo para Tecnolar
        </Boton>
      </div>
      <div className="flex items-center justify-between">
        <Boton variante="fantasma" onClick={deshacer} disabled={!g.pila.length}>
          <ArrowLeft size={18} /> Volver
        </Boton>
        <Boton variante="fantasma" onClick={empezarDeNuevo}>
          <RotateCcw size={16} /> Empezar de nuevo
        </Boton>
      </div>
    </div>
  );
}

function conMemoria(r: Respuestas, m: MemoriaProveedor): Respuestas {
  return {
    ...r,
    proveedor: m.nombre,
    incluyeIva: r.incluyeIva ?? m.incluyeIva,
    uxb: { ...m.uxb, ...r.uxb },
    iva: { ...m.iva, ...r.iva },
  };
}

function Encabezado({ paso, titulo, bajada }: { paso: number; titulo: string; bajada: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-acento">Paso {paso} de 4</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{titulo}</h1>
      {bajada && <p className="mt-1 text-tinta-suave">{bajada}</p>}
    </div>
  );
}

function SubirBotones({ onArchivos, hayHojas }: { onArchivos: (f: FileList | null) => void; hayHojas: boolean }) {
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onArchivos(e.target.files); e.target.value = ""; }} />
      <input ref={archivo} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { onArchivos(e.target.files); e.target.value = ""; }} />
      <Boton variante={hayHojas ? "secundario" : "primario"} onClick={() => camara.current?.click()}>
        <Camera size={20} /> {hayHojas ? "Agregar otra hoja" : "Sacar foto"}
      </Boton>
      <Boton variante="secundario" onClick={() => archivo.current?.click()}>
        <FileUp size={20} /> Subir foto o PDF
      </Boton>
    </div>
  );
}

function Leyendo() {
  const frases = ["Leyendo la factura…", "Copiando cada fila…", "Controlando los números…", "Ya casi…"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, frases.length - 1)), 12000);
    return () => clearInterval(t);
  }, [frases.length]);
  return (
    <div className="flex flex-col items-center gap-4 py-10 text-center">
      <Loader2 className="animate-spin text-acento" size={44} />
      <p className="text-lg font-bold">{frases[i]}</p>
      <p className="text-sm text-tinta-suave">Puede tardar uno o dos minutos. No cierres la página.</p>
    </div>
  );
}

function ResumenLectura({ estado, f }: { estado: ReturnType<typeof evaluar>; f: FacturaLeida }) {
  const malas = estado.controlFilas.filter((c) => c.diferencias.length && !c.item.motivoExcluido).length;
  const totOk = estado.totales.every((t) => t.ok);
  return (
    <Aviso tipo={malas || !totOk ? "revisar" : "ok"}>
      Leí {f.tipo_comprobante?.toLowerCase() ?? "la factura"} con {estado.items.filter((i) => i.esArticulo).length} artículos.{" "}
      {malas ? `Hay ${malas} fila${malas > 1 ? "s" : ""} que no cierra${malas > 1 ? "n" : ""}: te las pregunto de a una.` : totOk && estado.totales.length ? "✓ Todas las filas y los totales cierran." : "✓ Todas las filas cierran."}
    </Aviso>
  );
}

// ---------- Cada tipo de pregunta ----------
function PreguntaVista({ p, f, respuestas, responder }: { p: Pregunta; f: FacturaLeida; respuestas: Respuestas; responder: (c: Partial<Respuestas>, texto?: string) => void }) {
  if (p.tipo === "proveedor") return <PreguntaProveedor sugerido={p.sugerido} respuestas={respuestas} responder={responder} />;
  if (p.tipo === "incluyeIva")
    return (
      <Tarjeta className="space-y-3">
        <h2 className="text-xl font-bold">¿Los precios de esta factura incluyen IVA?</h2>
        <p className="text-sm text-tinta-suave">Es un {f.tipo_comprobante?.toLowerCase() ?? "comprobante"} que no muestra el IVA aparte.</p>
        <Opcion numero={1} onClick={() => responder({ incluyeIva: "si" }, "Les saco el IVA a los precios.")}>Sí, incluyen IVA</Opcion>
        <Opcion numero={2} onClick={() => responder({ incluyeIva: "no" }, "Los precios quedan como están (sin IVA).")}>No, son sin IVA</Opcion>
        <Opcion numero={3} onClick={() => responder({ incluyeIva: "nose" }, "Los tomo sin IVA y lo dejo anotado.")}>No sé</Opcion>
      </Tarjeta>
    );
  if (p.tipo === "iva")
    return (
      <Tarjeta className="space-y-3">
        <h2 className="text-xl font-bold">¿Qué IVA lleva {p.descripcion}?</h2>
        {[21, 10.5, 27].map((a, i) => (
          <Opcion key={a} numero={i + 1} onClick={() => responder({ iva: { ...respuestas.iva, [p.codigo]: a } }, `${p.descripcion} queda con IVA ${num(a, 1)}%.`)}>
            {num(a, 1)}%
          </Opcion>
        ))}
        <Opcion numero={4} onClick={() => responder({ iva: { ...respuestas.iva, [p.codigo]: "nose" } }, "Le pongo 21% y lo dejo anotado.")}>No sé</Opcion>
      </Tarjeta>
    );
  if (p.tipo === "uxb") return <PreguntaUxb codigo={p.codigo} descripcion={p.descripcion} respuestas={respuestas} responder={responder} />;
  if (p.tipo === "totales")
    return (
      <Tarjeta className="space-y-3">
        <h2 className="text-xl font-bold">Los totales no cierran</h2>
        <p className="text-sm text-tinta-suave">La suma de las filas no da lo que dice el pie de la factura. Puede faltar una fila (por ejemplo, una hoja que no se subió) o haber un número mal leído.</p>
        <TablaTotales totales={p.totales} />
        <Opcion numero={1} onClick={() => responder({ aceptarTotales: true }, "Seguimos igual. Queda anotado.")}>Revisé la factura, seguir igual</Opcion>
        <Opcion numero={2} onClick={() => { localStorage.removeItem(CLAVE_LOCAL); location.reload(); }}>Volver a subir las fotos</Opcion>
      </Tarjeta>
    );
  return <PreguntaFila indice={p.indice} item={p.item} diferencias={p.diferencias} f={f} respuestas={respuestas} responder={responder} />;
}

function PreguntaProveedor({ sugerido, respuestas, responder }: { sugerido: string | null; respuestas: Respuestas; responder: (c: Partial<Respuestas>, t?: string) => void }) {
  const [lista, setLista] = useState<MemoriaProveedor[]>([]);
  const [texto, setTexto] = useState("");
  useEffect(() => {
    fetch("/api/proveedores").then((r) => r.json()).then((d) => setLista(d.proveedores ?? [])).catch(() => {});
  }, []);
  const elegir = (m: MemoriaProveedor | null, nombre: string) => {
    const n = nombre.trim();
    if (!n) return;
    responder(m ? conMemoria(respuestas, m) : { proveedor: n.toUpperCase() }, m ? `Proveedor ${m.nombre}: uso lo que ya sé de él.` : `Proveedor ${n.toUpperCase()}.`);
  };
  return (
    <Tarjeta className="space-y-3">
      <h2 className="text-xl font-bold">¿De qué proveedor es esta factura?</h2>
      <p className="text-sm text-tinta-suave">
        {sugerido ? <>La factura dice <b className="text-tinta">{sugerido}</b>. </> : "La factura no dice el nombre. "}
        Elegilo o escribilo <b>como figura en Tecnolar</b>: es el que vas a elegir en el importador.
      </p>
      {lista.map((m, i) => (
        <Opcion key={m.nombre} numero={i + 1} onClick={() => elegir(m, m.nombre)}>
          {m.nombre}
        </Opcion>
      ))}
      <form
        className="flex gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          elegir(null, texto);
        }}
      >
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={lista.length ? "Otro: escribilo acá" : "Ej: COCA COLA"} className="min-h-14 flex-1 rounded-2xl border-2 border-borde bg-white px-4 text-base outline-none focus:border-acento" />
        <Boton type="submit" disabled={!texto.trim()}>
          <Check size={20} />
        </Boton>
      </form>
    </Tarjeta>
  );
}

function PreguntaUxb({ codigo, descripcion, respuestas, responder }: { codigo: string; descripcion: string; respuestas: Respuestas; responder: (c: Partial<Respuestas>, t?: string) => void }) {
  const [otro, setOtro] = useState("");
  const set = (n: number) => responder({ uxb: { ...respuestas.uxb, [codigo]: n } }, `${descripcion} queda en ${n} por caja.`);
  return (
    <Tarjeta className="space-y-3">
      <h2 className="text-xl font-bold">¿Cuántas unidades trae la caja de {descripcion}?</h2>
      <p className="text-sm text-tinta-suave">No se puede saber por la descripción. Fijate en la caja o en la góndola.</p>
      <div className="grid grid-cols-2 gap-3">
        {[6, 8, 12, 24].map((n, i) => (
          <Opcion key={n} numero={i + 1} onClick={() => set(n)}>
            {n} unidades
          </Opcion>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(otro); if (n > 0) set(n); }}>
        <input inputMode="numeric" value={otro} onChange={(e) => setOtro(e.target.value.replace(/\D/g, ""))} placeholder="Otra cantidad" className="min-h-14 flex-1 rounded-2xl border-2 border-borde bg-white px-4 text-base outline-none focus:border-acento" />
        <Boton type="submit" disabled={!Number(otro)}>
          <Check size={20} />
        </Boton>
      </form>
    </Tarjeta>
  );
}

const NOMBRES: Partial<Record<CampoNumerico, string>> = {
  cantidad: "Cantidad",
  bultos: "Bultos",
  unidades: "Unidades",
  precio_unitario: "Precio unitario",
  precio_neto: "Precio neto",
  descuento: "Descuento",
  bonif_pct: "% Bonif.",
  subtotal: "Subtotal",
  iva: "IVA",
  imp_internos: "Imp. internos",
  total: "Total",
};

function PreguntaFila({ indice, item, diferencias, f, respuestas, responder }: { indice: number; item: ReturnType<typeof evaluar>["items"][number]; diferencias: { regla: string; esperado: number; leido: number }[]; f: FacturaLeida; respuestas: Respuestas; responder: (c: Partial<Respuestas>, t?: string) => void }) {
  const campos = (Object.keys(NOMBRES) as CampoNumerico[]).filter((c) => item.v[c] != null || item.fila[c] != null);
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(campos.map((c) => [c, item.v[c] != null ? String(item.v[c]).replace(".", ",") : ""])));
  const guardar = () => {
    const corr: Partial<Record<CampoNumerico, number>> = {};
    for (const c of campos) {
      const n = Number((valores[c] ?? "").replace(/\./g, "").replace(",", "."));
      if (valores[c] !== "" && Number.isFinite(n) && n !== item.v[c]) corr[c] = n;
    }
    responder({ correcciones: { ...respuestas.correcciones, [indice]: { ...respuestas.correcciones?.[indice], ...corr } } }, `Corregí ${item.descripcion}.`);
  };
  return (
    <Tarjeta className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Esta fila no cierra</h2>
        <p className="mt-1 font-semibold">
          {item.codigo} · {item.descripcion}
        </p>
      </div>
      <ul className="space-y-1 rounded-2xl bg-revisar-suave p-3 text-sm text-revisar">
        {diferencias.map((d, i) => (
          <li key={i}>
            {d.regla}: con lo que leí da <b className="numeros">{num(d.esperado, 2)}</b>, pero en la factura leí <b className="numeros">{num(d.leido, 2)}</b>.
          </li>
        ))}
      </ul>
      <p className="text-sm text-tinta-suave">Mirá esta fila en la factura en papel y corregí el número que esté mal:</p>
      <div className="grid grid-cols-2 gap-3">
        {campos.map((c) => (
          <label key={c} className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-tinta-suave">{NOMBRES[c]}</span>
            <input inputMode="decimal" value={valores[c]} onChange={(e) => setValores((v) => ({ ...v, [c]: e.target.value }))} className="numeros mt-1 min-h-12 w-full rounded-xl border-2 border-borde bg-white px-3 text-base outline-none focus:border-acento" />
          </label>
        ))}
      </div>
      <Boton className="w-full" onClick={guardar}>
        <Check size={20} /> Guardar corrección
      </Boton>
      <Opcion numero={2} onClick={() => responder({ aceptarDiferencia: { ...respuestas.aceptarDiferencia, [indice]: true } }, "La dejo como está, queda anotado.")}>
        Está bien así, la factura dice eso
      </Opcion>
      <Opcion numero={3} onClick={() => responder({ excluir: { ...respuestas.excluir, [indice]: true } }, `Saqué ${item.descripcion} del archivo.`)}>
        Sacar este artículo del archivo
      </Opcion>
      {f.tipo_comprobante && <p className="text-xs text-tinta-suave">Comprobante: {f.tipo_comprobante}</p>}
    </Tarjeta>
  );
}

// ---------- Revisión ----------
function TablaTotales({ totales }: { totales: { nombre: string; factura: number; suma: number; ok: boolean }[] }) {
  return (
    <table className="numeros w-full text-sm">
      <thead>
        <tr className="text-left text-xs uppercase tracking-wide text-tinta-suave">
          <th className="py-1"></th>
          <th className="py-1 text-right">Factura</th>
          <th className="py-1 text-right">Suma</th>
        </tr>
      </thead>
      <tbody>
        {totales.map((t) => (
          <tr key={t.nombre} className={t.ok ? "" : "font-bold text-mal"}>
            <td className="py-1">{t.ok ? "✓" : "✗"} {t.nombre}</td>
            <td className="py-1 text-right">{pesos(t.factura)}</td>
            <td className="py-1 text-right">{pesos(t.suma)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ControlTotales({ estado }: { estado: ReturnType<typeof evaluar> }) {
  const ok = estado.totales.every((t) => t.ok);
  const total = estado.totales.find((t) => t.nombre.startsWith("Total"));
  if (!estado.totales.length) return <Aviso tipo="revisar">La factura no tiene totales para controlar: revisá los números con atención.</Aviso>;
  return ok ? <Aviso tipo="ok">✓ La factura cierra{total ? `: ${pesos(total.factura)}` : ""}. Todas las filas controladas.</Aviso> : <Tarjeta><h3 className="mb-2 font-bold text-mal">Los totales no cierran</h3><TablaTotales totales={estado.totales} /></Tarjeta>;
}

function FilaRevision({ fila, item, respuestas, responder }: { fila: ReturnType<typeof evaluar>["filas"][number]; item: ReturnType<typeof evaluar>["items"][number]; respuestas: Respuestas; responder: (c: Partial<Respuestas>, t?: string) => void }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <li className="px-4 py-3 sm:px-6">
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setAbierta((a) => !a)}>
        <span>
          <span className="block font-bold leading-snug">{fila.DESCRIPCION}</span>
          <span className="numeros text-xs text-tinta-suave">
            Cód. {fila.CODARTPROV} · {fila.UXB} por caja · IVA {num(fila.TASAIVA, 1)}%{fila.B1 ? ` · bonif. ${num(fila.B1, 2)}%` : ""}
            {fila["IMP INT"] ? ` · imp. int. ${num(fila["IMP INT"], 3)}%` : ""}
          </span>
        </span>
        <span className="numeros shrink-0 text-right">
          <span className="block text-lg font-extrabold">{pesos(costoQuePaga(fila))}</span>
          <span className="text-xs text-tinta-suave">por unidad</span>
        </span>
      </button>
      {abierta && item && (
        <div className="mt-3 space-y-3 rounded-2xl bg-fondo p-3 text-sm">
          <p className="numeros text-tinta-suave">
            Costo de lista {pesos(fila.PRECIOCOSTO, 4)} − {num(fila.B1, 2)}% = {pesos(costoQuePaga(fila))} por unidad, sin IVA.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">Por caja:</span>
            {[1, 2, 6, 8, 12, 24].map((n) => (
              <button key={n} type="button" onClick={() => responder({ uxb: { ...respuestas.uxb, [fila.CODARTPROV]: n } }, `${fila.DESCRIPCION}: ${n} por caja.`)} className={`min-h-10 rounded-xl border-2 px-3 font-bold ${fila.UXB === n ? "border-acento bg-acento-suave" : "border-borde bg-white"}`}>
                {n}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">IVA:</span>
            {[21, 10.5, 27].map((a) => (
              <button key={a} type="button" onClick={() => responder({ iva: { ...respuestas.iva, [fila.CODARTPROV]: a } }, `${fila.DESCRIPCION}: IVA ${num(a, 1)}%.`)} className={`min-h-10 rounded-xl border-2 px-3 font-bold ${fila.TASAIVA === a ? "border-acento bg-acento-suave" : "border-borde bg-white"}`}>
                {num(a, 1)}%
              </button>
            ))}
          </div>
          <button type="button" onClick={() => responder({ excluir: { ...respuestas.excluir, [item.indice]: true } }, `Saqué ${fila.DESCRIPCION}.`)} className="inline-flex items-center gap-1 font-semibold text-mal">
            <Trash2 size={16} /> Sacar del archivo
          </button>
        </div>
      )}
    </li>
  );
}

function ComoImportar({ proveedor }: { proveedor: string }) {
  return (
    <div className="rounded-2xl bg-fondo p-4 text-sm leading-relaxed">
      <h3 className="mb-2 text-base font-bold">Cómo cargarlo en Tecnolar</h3>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Abrí el <b>Importador de Datos</b> → pestaña <b>ARTICULOS</b>.</li>
        <li>En Proveedor, escribí las primeras letras y <b>hacé clic</b> en <b>{proveedor || "el proveedor"}</b> en la lista.</li>
        <li>Tocá <b>CARGAR ARTICULOS</b> y elegí el archivo que bajaste.</li>
        <li>Fijate la pestaña <b>Errores</b> y cuántos dice “Reconocidos” y “Nuevos”.</li>
        <li>Tocá <b>TILDAR RECONOCIDOS</b> y después <b>INCORPORAR CAMBIOS</b>.</li>
      </ol>
      <p className="mt-3 rounded-xl bg-revisar-suave p-3 font-semibold text-revisar">⚠️ Si alguno aparece como NUEVO, no lo incorpores: la factura no trae códigos de barras y quedaría un artículo que no se puede vender en la caja.</p>
      <p className="mt-2 text-tinta-suave">Si Tecnolar dice “External table is not in the expected format”, avisale a Tomás.</p>
    </div>
  );
}
