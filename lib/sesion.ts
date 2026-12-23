import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ErrorCita } from "./errores.ts";

// Un solo usuario: el barbero. La sesión es una cookie firmada con una clave
// derivada de la contraseña, así que cambiar la contraseña cierra las sesiones.
const COOKIE = "mashine_admin";
const DIAS = 14;
const MAX_FALLOS = 8;
const VENTANA = 15 * 60_000;

const contrasena = () => {
  const c = process.env.ADMIN_PASSWORD ?? "";
  return c.length >= 10 ? c : null;
};
const hash = (s: string) => createHash("sha256").update(s).digest();
const iguales = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));
const firmar = (texto: string, clave: string) =>
  createHmac("sha256", `mashine-sesion:${clave}`).update(texto).digest("base64url");

const cookie = (valor: string, segundos: number) =>
  `${COOKIE}=${valor}; Path=/api/admin; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict`;

const fallos = new Map<string, { n: number; desde: number }>();

/** Comprueba la contraseña y devuelve la cabecera Set-Cookie. */
export function entrar(intento: unknown, ip: string) {
  const clave = contrasena();
  if (!clave) throw new ErrorCita("sin-panel", "Falta configurar ADMIN_PASSWORD (mínimo 10 caracteres).", 503);
  const ahora = Date.now();
  for (const [k, v] of fallos) if (ahora - v.desde > VENTANA) fallos.delete(k);
  const previo = fallos.get(ip);
  if (previo && previo.n >= MAX_FALLOS)
    throw new ErrorCita("espera", "Demasiados intentos. Espera 15 minutos y vuelve a probar.", 429);
  if (typeof intento !== "string" || !iguales(intento, clave)) {
    fallos.set(ip, { n: (previo?.n ?? 0) + 1, desde: previo?.desde ?? ahora });
    throw new ErrorCita("clave", "La contraseña no es correcta.", 401);
  }
  fallos.delete(ip);
  const vence = String(ahora + DIAS * 86_400_000);
  return cookie(`${vence}.${firmar(vence, clave)}`, DIAS * 86_400);
}

export const salir = () => cookie("", 0);

const leerCookie = (req: Request, nombre: string) =>
  req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${nombre}=([^;]*)`))?.[1] ?? "";

export function exigirSesion(req: Request) {
  const clave = contrasena();
  const valor = leerCookie(req, COOKIE);
  const [vence, firma = ""] = valor.split(".");
  if (!clave || !iguales(firma, firmar(vence, clave)) || !(Number(vence) > Date.now()))
    throw new ErrorCita("sesion", "Entra con tu contraseña.", 401);
}

// Al volver de Google el navegador no envía la cookie de sesión (SameSite=Strict).
// Esta otra, firmada y de 10 minutos, demuestra que fue el barbero quien empezó.
const COOKIE_IDA = "mashine_google";
const cookieIda = (valor: string, segundos: number) =>
  `${COOKIE_IDA}=${valor}; Path=/api/admin/google/volver; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Lax`;

export function empezarIda(req: Request) {
  exigirSesion(req);
  const texto = `google-${Date.now() + 600_000}-${randomBytes(16).toString("hex")}`;
  const state = `${texto}.${firmar(texto, contrasena()!)}`;
  return { state, cookie: cookieIda(state, 600) };
}

export function comprobarVuelta(req: Request, state: string) {
  const clave = contrasena();
  const [texto, firma = ""] = state.split(".");
  if (
    !clave ||
    !iguales(state, leerCookie(req, COOKIE_IDA)) ||
    !iguales(firma, firmar(texto, clave)) ||
    !(Number(texto.split("-")[1]) > Date.now())
  )
    throw new ErrorCita("sesion", "La conexión caducó. Empieza otra vez desde el panel.", 401);
}
export const terminarIda = () => cookieIda("", 0);

export function redireccionGoogle(req: Request) {
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return `${proto}://${host}/api/admin/google/volver`;
}
