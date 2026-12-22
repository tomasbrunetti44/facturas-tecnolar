// Contraseña simple compartida (APP_PASSWORD). Sin contraseña configurada, la web queda abierta.
export const COOKIE = "acceso_facturas";

export async function firma(clave: string): Promise<string> {
  const datos = new TextEncoder().encode(`facturas-tecnolar:${clave}`);
  const hash = await crypto.subtle.digest("SHA-256", datos);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
