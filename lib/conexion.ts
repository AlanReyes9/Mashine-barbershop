import { ajustes, cambiarAjustes, type Ajustes } from "./ajustes.ts";
import { ErrorCita, sinCalendario } from "./errores.ts";

// El barbero inicia sesión con Google una vez. Se guarda su refresh token y con
// él se piden los permisos temporales para usar el calendario.

const CALENDARIO = "https://www.googleapis.com/auth/calendar.events";
type Google = NonNullable<Ajustes["google"]>;

export const conectado = (a: Ajustes) => !!a.google?.refresh;

const cache = ((globalThis as unknown as { accesoGoogle?: Cache }).accesoGoogle ??= {});
type Cache = { refresh?: string; token?: string; vence?: number };

const pedir = (g: Pick<Google, "clientId" | "clientSecret">, datos: Record<string, string>) =>
  fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, ...datos }),
    signal: AbortSignal.timeout(10_000),
  });

export async function accessToken(fresco = false): Promise<string> {
  const g = (await ajustes(fresco)).google;
  if (!g?.refresh) throw sinCalendario();
  if (cache.refresh === g.refresh && cache.vence! > Date.now() + 60_000) return cache.token!;
  const r = await pedir(g, { grant_type: "refresh_token", refresh_token: g.refresh });
  const d = await r.json().catch(() => ({}));
  if (r.ok) {
    Object.assign(cache, { refresh: g.refresh, token: d.access_token, vence: Date.now() + d.expires_in * 1000 });
    return d.access_token;
  }
  if (!["invalid_grant", "invalid_client", "unauthorized_client"].includes(d.error)) throw new Error(`Google token ${r.status}: ${d.error}`);
  // Permiso retirado o caducado. Quizá ya se reconectó desde otro servidor.
  if (!fresco) return accessToken(true);
  console.error(`Google retiró el permiso (${d.error}): hay que volver a conectar desde /admin`);
  throw sinCalendario();
}

export type EstadoGoogle = {
  clientId?: string;
  redireccion: string;
  correo?: string;
  /** La cuenta está guardada pero Google ya no acepta el permiso. */
  caducado?: boolean;
};

export async function estadoGoogle(a: Ajustes, redireccion: string): Promise<EstadoGoogle> {
  const base = { clientId: a.google?.clientId, redireccion };
  if (!conectado(a)) return base;
  const caducado = await accessToken().then(
    () => false,
    (e) => {
      // Si Google no responde ahora mismo, el permiso puede seguir siendo bueno.
      if (!(e instanceof ErrorCita)) console.error(e);
      return e instanceof ErrorCita;
    },
  );
  return { ...base, correo: a.google!.correo, caducado };
}

/** Con un código inventado, Google solo dice "invalid_client" si las claves están mal. */
export async function comprobarCliente(g: { clientId: string; clientSecret: string }, redireccion: string) {
  const r = await pedir(g, { grant_type: "authorization_code", code: "comprobacion", redirect_uri: redireccion });
  const d = await r.json().catch(() => ({}));
  return d.error !== "invalid_client";
}

export const urlPermiso = (clientId: string, redireccion: string, state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redireccion,
    response_type: "code",
    scope: `openid email ${CALENDARIO}`,
    // offline + consent: Google entrega siempre un refresh token.
    access_type: "offline",
    prompt: "select_account consent",
    state,
  })}`;

const retirar = (refresh: string) =>
  fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token: refresh }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});

/** Cambia el código de Google por el permiso, comprueba que sirve y lo guarda. */
export async function conectar(codigo: string, redireccion: string) {
  const g = (await ajustes(true)).google;
  if (!g) throw new ErrorCita("fallo", "Faltan las claves de Google.", 400);
  const r = await pedir(g, { grant_type: "authorization_code", code: codigo, redirect_uri: redireccion });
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
  let previo: Google | undefined;
  await cambiarAjustes((a) => {
    previo = a.google;
    if (a.google?.clientId !== g.clientId) throw new ErrorCita("fallo", "Las claves de Google cambiaron.");
    return { google: { ...a.google, correo, refresh: d.refresh_token } };
  });
  // Con la misma cuenta no se retira: Google anularía también el permiso nuevo.
  if (previo?.refresh && previo.correo !== correo) await retirar(previo.refresh);
}

export async function desconectar() {
  let previo: Google | undefined;
  await cambiarAjustes((a) => {
    previo = a.google;
    return { google: previo && { clientId: previo.clientId, clientSecret: previo.clientSecret } };
  });
  if (previo?.refresh) await retirar(previo.refresh);
}
