import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ajustes, cambiarAjustes, secreto, type Ajustes } from "./ajustes.ts";
import { ErrorCita } from "./errores.ts";

// Un solo usuario: el barbero. La primera contraseña es ADMIN_PASSWORD; luego se
// cambia desde el panel. Si se olvida, basta con cambiar ADMIN_PASSWORD en
// Vercel: al ser distinta de la de entonces, vuelve a mandar.
const COOKIE = "mashine_admin";
const DIAS = 14;
const MAX_FALLOS = 8;
const VENTANA = 15 * 60_000;
const MINIMO = 8;

const hash = (s: string) => createHash("sha256").update(s).digest();
const iguales = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));
const huella = (s: string) => createHmac("sha256", secreto("clave")).update(s).digest("base64url");
const derivar = (clave: string, sal: string) => scryptSync(clave, sal, 32).toString("base64url");

const inicial = () => process.env.ADMIN_PASSWORD ?? "";
const propia = (a: Ajustes) => (a.clave?.env === huella(inicial()) ? a.clave : null);
const acierta = (a: Ajustes, intento: string) => {
  const c = propia(a);
  return c ? iguales(derivar(intento, c.sal), c.hash) : iguales(intento, inicial());
};
// La firma depende de la contraseña: cambiarla cierra las sesiones abiertas.
const firmar = (a: Ajustes, texto: string) =>
  createHmac("sha256", secreto("sesion")).update(`${propia(a)?.hash ?? huella(inicial())}:${texto}`).digest("base64url");
const hayClave = (a: Ajustes) => !!propia(a) || inicial().length >= MINIMO;

const FACILES = ["12345678", "123456789", "1234567890", "password", "contraseña", "qwertyui", "11111111", "00000000", "87654321", "barberia", "barbershop", "mashine1"];
export const claveFacil = (a: Ajustes) => !propia(a) && FACILES.includes(inicial().toLowerCase());

export function cambiarClave({ actual, nueva }: Record<string, unknown>) {
  if (typeof nueva !== "string" || nueva.length < MINIMO || nueva.length > 100)
    throw new ErrorCita("datos", `La contraseña nueva debe tener al menos ${MINIMO} caracteres.`, 400);
  if (FACILES.includes(nueva.toLowerCase())) throw new ErrorCita("datos", "Esa contraseña es muy fácil de adivinar. Usa otra.", 400);
  return cambiarAjustes((a) => {
    if (typeof actual !== "string" || !acierta(a, actual)) throw new ErrorCita("datos", "La contraseña actual no es correcta.", 400);
    const sal = randomBytes(16).toString("base64url");
    return { clave: { sal, hash: derivar(nueva, sal), env: huella(inicial()) } };
  });
}

const cookie = (valor: string, segundos: number) =>
  `${COOKIE}=${valor}; Path=/api/admin; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict`;

const fallos = new Map<string, { n: number; desde: number }>();

/** Comprueba la contraseña y devuelve la cabecera Set-Cookie. */
export async function entrar(intento: unknown, ip: string) {
  const a = await ajustes(true);
  if (!hayClave(a)) throw new ErrorCita("sin-panel", "Falta configurar ADMIN_PASSWORD (mínimo 8 caracteres).", 503);
  const ahora = Date.now();
  for (const [k, v] of fallos) if (ahora - v.desde > VENTANA) fallos.delete(k);
  const previo = fallos.get(ip);
  if (previo && previo.n >= MAX_FALLOS)
    throw new ErrorCita("espera", "Demasiados intentos. Espera 15 minutos y vuelve a probar.", 429);
  if (typeof intento !== "string" || !acierta(a, intento)) {
    fallos.set(ip, { n: (previo?.n ?? 0) + 1, desde: previo?.desde ?? ahora });
    throw new ErrorCita("clave", "La contraseña no es correcta.", 401);
  }
  fallos.delete(ip);
  return abrirSesion(a);
}

export function abrirSesion(a: Ajustes) {
  const vence = String(Date.now() + DIAS * 86_400_000);
  return cookie(`${vence}.${firmar(a, vence)}`, DIAS * 86_400);
}

export const salir = () => cookie("", 0);

const leerCookie = (req: Request, nombre: string) =>
  req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${nombre}=([^;]*)`))?.[1] ?? "";

export async function exigirSesion(req: Request) {
  const valor = leerCookie(req, COOKIE);
  // Si no vale, se mira otra vez sin caché: la contraseña pudo cambiar en otro servidor.
  if (valor && (vale(await ajustes(), valor) || vale(await ajustes(true), valor))) return;
  throw new ErrorCita("sesion", "Entra con tu contraseña.", 401);
}
function vale(a: Ajustes, valor: string) {
  const [vence, firma = ""] = valor.split(".");
  return hayClave(a) && iguales(firma, firmar(a, vence)) && Number(vence) > Date.now();
}

// Al volver de Google el navegador no envía la cookie de sesión (SameSite=Strict).
// Esta otra, firmada y de 10 minutos, demuestra que fue el barbero quien empezó.
const COOKIE_IDA = "mashine_google";
const cookieIda = (valor: string, segundos: number) =>
  `${COOKIE_IDA}=${valor}; Path=/api/admin/google/volver; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Lax`;

export async function empezarIda(req: Request) {
  await exigirSesion(req);
  const texto = `google-${Date.now() + 600_000}-${randomBytes(16).toString("hex")}`;
  const state = `${texto}.${firmar(await ajustes(), texto)}`;
  return { state, cookie: cookieIda(state, 600) };
}

export async function comprobarVuelta(req: Request, state: string) {
  const a = await ajustes();
  const [texto, firma = ""] = state.split(".");
  if (
    !hayClave(a) ||
    !iguales(state, leerCookie(req, COOKIE_IDA)) ||
    !iguales(firma, firmar(a, texto)) ||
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
