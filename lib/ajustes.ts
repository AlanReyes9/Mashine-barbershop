import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { guardarAjustes, leerAjustes } from "./almacen.ts";
import { INICIAL, type Web } from "./negocio.ts";

// Todos los ajustes del panel, también las claves de Google y PayPal, viven en
// un archivo cifrado con CLAVE_AJUSTES.

export type Ajustes = Web & {
  google?: { clientId: string; clientSecret: string; correo?: string; refresh?: string };
  paypal?: { clientId: string; clientSecret: string; activo: boolean };
  /** Contraseña puesta desde el panel. `env` es la huella de ADMIN_PASSWORD de entonces. */
  clave?: { sal: string; hash: string; env: string };
};

export function secreto(uso: string) {
  const s = process.env.CLAVE_AJUSTES;
  if (!s && process.env.VERCEL) throw new Error("Falta CLAVE_AJUSTES");
  return createHash("sha256").update(`mashine-${uso}:${s ?? "local"}`).digest();
}

function cifrar(o: object) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secreto("ajustes"), iv);
  const datos = Buffer.concat([c.update(JSON.stringify(o)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), datos]).toString("base64url");
}
// Si no se puede descifrar, falla: tratarlo como vacío haría que el siguiente
// guardado borrara todos los ajustes.
function descifrar(texto: string): Partial<Ajustes> {
  const b = Buffer.from(texto, "base64url");
  const d = createDecipheriv("aes-256-gcm", secreto("ajustes"), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
}

// En globalThis porque Next empaqueta las páginas y la API por separado.
const cache = ((globalThis as unknown as { ajustes?: Cache }).ajustes ??= {});
type Cache = { valor?: Ajustes; hasta?: number };
const recordar = (valor: Ajustes) => {
  cache.valor = valor;
  cache.hasta = Date.now() + 30_000;
  return valor;
};

async function releer() {
  const r = await leerAjustes();
  return { valor: { ...INICIAL, ...(r && descifrar(r.texto)) } as Ajustes, etag: r?.etag };
}

/** Un cambio hecho en otro servidor tarda como mucho 30 segundos en verse. */
export async function ajustes(fresco = false): Promise<Ajustes> {
  if (!fresco && cache.valor && cache.hasta! > Date.now()) return cache.valor;
  return recordar((await releer()).valor);
}

/** Cambia parte de los ajustes sin pisar lo que se guarde a la vez. */
export async function cambiarAjustes(f: (a: Ajustes) => Partial<Ajustes>): Promise<Ajustes> {
  for (let i = 0; i < 5; i++) {
    const { valor, etag } = await releer();
    const nuevo = { ...valor, ...f(valor) };
    if (await guardarAjustes(cifrar(nuevo), etag)) return recordar(nuevo);
  }
  throw new Error("No se pudieron guardar los ajustes");
}
