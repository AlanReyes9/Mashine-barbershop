export class ErrorAPI extends Error {
  codigo?: string;
}

/** Un Blob se envía tal cual; lo demás, como JSON. */
export async function api<T>(ruta: string, cuerpo?: object, method = "POST"): Promise<T> {
  let r: Response;
  try {
    r = await fetch(
      ruta,
      cuerpo instanceof Blob
        ? { method, body: cuerpo }
        : cuerpo && { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) },
    );
  } catch {
    throw new ErrorAPI("No hay conexión. Revisa tu internet e inténtalo otra vez.");
  }
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const e = new ErrorAPI(d.error ?? "Algo falló. Inténtalo otra vez.");
  e.codigo = d.codigo;
  throw e;
}
