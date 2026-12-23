import { BlobPreconditionFailedError, del, get, put } from "@vercel/blob";

// Almacén privado de Vercel Blob: un archivo cifrado con los ajustes y las
// fotos de la portada. En local, sin Blob, todo queda en memoria.
const RUTA = "ajustes.txt";
const local = ((globalThis as unknown as { almacenLocal?: Map<string, Buffer> }).almacenLocal ??= new Map());

const enBlob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
function exigir() {
  if (!enBlob() && process.env.VERCEL) throw new Error("Falta el almacén de Vercel Blob");
}
const espera = () => AbortSignal.timeout(15_000);

async function bajar(ruta: string, useCache: boolean) {
  const r = await get(ruta, { access: "private", useCache, abortSignal: espera() });
  if (!r?.stream) return null;
  // Si la red comprime el archivo, marca la etiqueta como débil (W/) y al guardar no coincidiría.
  return { datos: Buffer.from(await new Response(r.stream).arrayBuffer()), etag: r.blob.etag.replace(/^W\//, "") };
}

export async function leerAjustes(): Promise<{ texto: string; etag: string } | null> {
  exigir();
  if (!enBlob()) {
    const texto = local.get(RUTA)?.toString();
    return texto ? { texto, etag: texto } : null;
  }
  const r = await bajar(RUTA, false);
  return r && { texto: r.datos.toString(), etag: r.etag };
}

/** Devuelve false si otra persona guardó entre medias: hay que releer y repetir. */
export async function guardarAjustes(texto: string, etag?: string): Promise<boolean> {
  exigir();
  if (!enBlob()) {
    if (local.get(RUTA)?.toString() !== etag) return false;
    local.set(RUTA, Buffer.from(texto));
    return true;
  }
  try {
    await put(RUTA, texto, {
      access: "private",
      contentType: "application/octet-stream",
      cacheControlMaxAge: 60,
      abortSignal: espera(),
      ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
    });
    return true;
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) return false;
    // Primer guardado: si el archivo ya existe es que alguien se adelantó.
    if (!etag && (await leerAjustes())) return false;
    throw e;
  }
}

const rutaFoto = (id: string) => `fotos/${id}`;
export async function guardarFoto(id: string, datos: Buffer, contentType: string) {
  exigir();
  if (!enBlob()) return void local.set(rutaFoto(id), datos);
  await put(rutaFoto(id), datos, { access: "private", contentType, abortSignal: espera() });
}
export async function leerFoto(id: string) {
  exigir();
  return enBlob() ? ((await bajar(rutaFoto(id), true))?.datos ?? null) : (local.get(rutaFoto(id)) ?? null);
}
export async function borrarFoto(id: string) {
  exigir();
  if (!enBlob()) return void local.delete(rutaFoto(id));
  await del(rutaFoto(id));
}
