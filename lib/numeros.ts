// Números de facturas argentinas: "9.992,60", "17.487,05-", "64375.51", "$ 2.533.008,32", "1.576".
// Devuelve null si no hay número.
export function parsearNumero(texto: string | number | null | undefined): number | null {
  if (texto == null) return null;
  if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
  let s = texto.trim();
  if (!s) return null;
  const negativo = /-\s*$/.test(s) || /^\s*-/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/[^0-9.,]/g, "");
  if (!/[0-9]/.test(s)) return null;
  const ultimaComa = s.lastIndexOf(",");
  const ultimoPunto = s.lastIndexOf(".");
  let normal: string;
  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    // El separador que aparece último es el decimal.
    normal = ultimaComa > ultimoPunto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (ultimaComa >= 0) {
    const partes = s.split(",");
    // "1,576" con un solo grupo de 3 cifras es ambiguo; en facturas argentinas la coma es decimal.
    normal = partes.length > 2 ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (ultimoPunto >= 0) {
    const partes = s.split(".");
    const despues = partes[partes.length - 1];
    // Varios puntos, o uno seguido de exactamente 3 cifras ("1.576"): son de miles.
    normal = partes.length > 2 || despues.length === 3 ? s.replace(/\./g, "") : s;
  } else normal = s;
  const n = Number(normal);
  if (!Number.isFinite(n)) return null;
  return negativo ? -n : n;
}

export const redondear = (n: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round((n + Number.EPSILON) * f) / f;
};

// $ 1.234.567,89
export function pesos(n: number | null | undefined, decimales = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return "$ " + n.toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

export function num(n: number | null | undefined, decimales = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: decimales });
}
