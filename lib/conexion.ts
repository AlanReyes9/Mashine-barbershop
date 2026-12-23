import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { guardar, hayAlmacen, leer } from "./almacen.ts";
import { ErrorCita, sinCalendario } from "./errores.ts";

// El barbero inicia sesión con Google una vez. Guardamos su refresh token
// cifrado y con él se piden los permisos temporales para usar el calendario.

const CALENDARIO = "https://www.googleapis.com/auth/calendar.events";
const TOKEN = "https://oauth2.googleapis.com/token";

type Guardado = { correo: string; refresh: string } | { desconectado: true };
export type Modo = "google" | "demo" | "nada";

export const googleConfigurado = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const clave = () => createHash("sha256").update(`mashine-google:${process.env.GOOGLE_CLIENT_SECRET}`).digest();

function cifrar(o: Guardado) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(), iv);
  const datos = Buffer.concat([c.update(JSON.stringify(o)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), datos]).toString("base64url");
}
function descifrar(texto: string): Guardado {
  const b = Buffer.from(texto, "base64url");
  const d = createDecipheriv("aes-256-gcm", clave(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
}

// En globalThis porque Next empaqueta las páginas y la API por separado: con
// variables del módulo, la web tardaría en enterarse de que se conectó la cuenta.
const cache = ((globalThis as unknown as { conexionGoogle?: Cache }).conexionGoogle ??= {});
type Cache = {
  memoria?: { valor: Guardado | null; hasta: number };
  acceso?: { refresh: string; token: string; vence: number };
};

async function cargar(fresco = false): Promise<Guardado | null> {
  if (!googleConfigurado()) return null;
  if (!fresco && cache.memoria && cache.memoria.hasta > Date.now()) return cache.memoria.valor;
  const texto = await leer(fresco);
  let valor: Guardado | null = null;
  if (texto) {
    try {
      valor = descifrar(texto);
    } catch {
      // Cambió GOOGLE_CLIENT_SECRET: hay que volver a conectar.
      valor = { desconectado: true };
    }
  }
  cache.memoria = { valor, hasta: Date.now() + (valor && "refresh" in valor ? 300_000 : 20_000) };
  return valor;
}

async function escribir(valor: Guardado) {
  await guardar(cifrar(valor));
  cache.memoria = { valor, hasta: Date.now() + 20_000 };
  cache.acceso = undefined;
}

/** Con una cuenta conectada todo es real; si no, demostración (DEMO=1) o nada. */
export async function modo(): Promise<Modo> {
  const c = await cargar();
  if (c) return "refresh" in c ? "google" : "nada";
  return process.env.DEMO === "1" ? "demo" : "nada";
}

const pedir = (datos: Record<string, string>) =>
  fetch(TOKEN, {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...datos,
    }),
    signal: AbortSignal.timeout(10_000),
  });

export async function accessToken(fresco = false): Promise<string> {
  const c = await cargar(fresco);
  if (!c || !("refresh" in c)) throw sinCalendario();
  if (cache.acceso?.refresh === c.refresh && cache.acceso.vence > Date.now() + 60_000) return cache.acceso.token;
  const r = await pedir({ grant_type: "refresh_token", refresh_token: c.refresh });
  const d = await r.json().catch(() => ({}));
  if (r.ok) {
    cache.acceso = { refresh: c.refresh, token: d.access_token, vence: Date.now() + d.expires_in * 1000 };
    return cache.acceso.token;
  }
  if (d.error !== "invalid_grant") throw new Error(`Google token ${r.status}: ${d.error}`);
  // Permiso retirado o caducado. Quizá ya se reconectó desde otro servidor.
  if (!fresco) return accessToken(true);
  console.error("Google retiró el permiso: hay que volver a conectar desde /admin");
  throw sinCalendario();
}

export type EstadoGoogle = {
  configurado: boolean;
  redireccion: string;
  modo: Modo;
  correo?: string;
  /** La cuenta está guardada pero Google ya no acepta el permiso. */
  caducado?: boolean;
};

export async function estadoGoogle(redireccion: string): Promise<EstadoGoogle> {
  const c = await cargar(true);
  const base = { configurado: googleConfigurado() && hayAlmacen(), redireccion, modo: await modo() };
  if (!c || !("refresh" in c)) return base;
  const caducado = await accessToken().then(
    () => false,
    (e) => {
      if (e instanceof ErrorCita) return true;
      throw e;
    },
  );
  return { ...base, correo: c.correo, caducado };
}

export function urlPermiso(redireccion: string, state: string) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redireccion,
    response_type: "code",
    scope: `openid email ${CALENDARIO}`,
    // offline + consent: Google entrega siempre un refresh token.
    access_type: "offline",
    prompt: "select_account consent",
    state,
  })}`;
}

const retirar = (refresh: string) =>
  fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token: refresh }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});

/** Cambia el código de Google por el permiso, comprueba que sirve y lo guarda. */
export async function conectar(codigo: string, redireccion: string) {
  const r = await pedir({ grant_type: "authorization_code", code: codigo, redirect_uri: redireccion });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.refresh_token) {
    console.error(`Google no entregó el permiso: ${r.status} ${d.error ?? ""}`);
    throw new ErrorCita("fallo", "Google no completó la conexión.", 502);
  }
  if (!String(d.scope ?? "").split(" ").includes(CALENDARIO)) throw new ErrorCita("permiso", "Falta el permiso del calendario.", 400);

  const prueba = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1", {
    headers: { Authorization: `Bearer ${d.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!prueba.ok) {
    console.error(`Google Calendar ${prueba.status}: ${await prueba.text()}`);
    throw new ErrorCita("api", "La API de Google Calendar no está activada.", 502);
  }

  // El id_token llega directamente de Google por HTTPS.
  const correo = JSON.parse(Buffer.from(d.id_token.split(".")[1], "base64url").toString()).email as string;
  const previo = await cargar(true);
  await escribir({ correo, refresh: d.refresh_token });
  // Con la misma cuenta no se retira: Google anularía también el permiso nuevo.
  if (previo && "refresh" in previo && previo.correo !== correo) await retirar(previo.refresh);
}

export async function desconectar() {
  const previo = await cargar(true);
  if (!previo || !("refresh" in previo)) return;
  await escribir({ desconectado: true });
  await retirar(previo.refresh);
}
