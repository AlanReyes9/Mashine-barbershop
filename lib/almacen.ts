import { get, put } from "@vercel/blob";

// Un único archivo privado en Vercel Blob con la conexión de Google, ya cifrada.
const RUTA = "google.txt";
const global_ = globalThis as unknown as { almacenLocal?: string };

const enBlob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
/** En local, sin Blob, se guarda en memoria y se pierde al reiniciar. */
export const hayAlmacen = () => enBlob() || !process.env.VERCEL;

/** `fresco` evita la caché de Vercel (máximo un minuto de retraso). */
export async function leer(fresco: boolean): Promise<string | null> {
  if (!enBlob()) return global_.almacenLocal ?? null;
  const r = await get(RUTA, { access: "private", useCache: !fresco, abortSignal: AbortSignal.timeout(10_000) });
  return r?.stream ? new Response(r.stream).text() : null;
}

export async function guardar(texto: string) {
  if (!enBlob()) return void (global_.almacenLocal = texto);
  await put(RUTA, texto, { access: "private", allowOverwrite: true, contentType: "text/plain", cacheControlMaxAge: 60 });
}
