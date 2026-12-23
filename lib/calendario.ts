import { createSign, randomUUID } from "node:crypto";
import { instante, type Rango } from "./horario.ts";

// Google Calendar es la única "base de datos": lo que esté ocupado ahí no se
// puede reservar, y borrar un evento libera la hora.

export type Evento = {
  id: string;
  status?: string;
  created?: string;
  summary?: string;
  description?: string;
  transparency?: string;
  colorId?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  extendedProperties?: { private?: Record<string, string> };
};
export type EventoNuevo = Omit<Evento, "id" | "created" | "status">;

export interface Calendario {
  listar(desde: number, hasta: number, propiedad?: string): Promise<Evento[]>;
  obtener(id: string): Promise<Evento | null>;
  crear(e: EventoNuevo): Promise<Evento>;
  cambiar(id: string, e: Partial<EventoNuevo>): Promise<void>;
  borrar(id: string): Promise<void>;
}

export const props = (e: Evento) => e.extendedProperties?.private ?? {};
/** Los eventos de día completo cuentan de medianoche a medianoche en la barbería. */
export const rangoDe = (e: Evento): Rango => ({
  inicio: e.start.dateTime ? Date.parse(e.start.dateTime) : instante(e.start.date!),
  fin: e.end.dateTime ? Date.parse(e.end.dateTime) : instante(e.end.date!),
});

export const esDemo = () => process.env.DEMO === "1";
export const hayCalendario = () =>
  esDemo() ||
  !!(process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_CALENDAR_ID);

let token: { valor: string; vence: number } | undefined;

async function accessToken() {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: process.env.GOOGLE_CLIENT_EMAIL,
    scope: "https://www.googleapis.com/auth/calendar.events",
    aud: "https://oauth2.googleapis.com/token",
    iat,
    exp: iat + 3600,
  })}`;
  // En Vercel la clave suele pegarse con \n literales.
  const clave = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n").replace(/^"|"$/g, "");
  const firma = createSign("RSA-SHA256").update(cuerpo).sign(clave, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${cuerpo}.${firma}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Google token ${r.status}: ${await r.text()}`);
  const d = await r.json();
  token = { valor: d.access_token, vence: Date.now() + d.expires_in * 1000 };
  return token.valor;
}

/** Devuelve null si el evento ya no existe. */
async function google(metodo: string, ruta: string, cuerpo?: object) {
  const cal = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!);
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${cal}/events${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: cuerpo && JSON.stringify(cuerpo),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  // Solo en rutas de un evento: un 404 al listar o crear es un calendario mal configurado.
  if (ruta.startsWith("/") && (r.status === 404 || r.status === 410)) return null;
  if (!r.ok) throw new Error(`Google Calendar ${metodo} ${r.status}: ${await r.text()}`);
  return r.status === 204 ? {} : r.json();
}

const deGoogle: Calendario = {
  async listar(desde, hasta, propiedad) {
    const eventos: Evento[] = [];
    let pagina: string | undefined;
    do {
      const q = new URLSearchParams({
        timeMin: new Date(desde).toISOString(),
        timeMax: new Date(hasta).toISOString(),
        singleEvents: "true",
        maxResults: "250",
        ...(propiedad && { privateExtendedProperty: propiedad }),
        ...(pagina && { pageToken: pagina }),
      });
      const d = await google("GET", `?${q}`);
      eventos.push(...(d.items ?? []));
      pagina = d.nextPageToken;
    } while (pagina);
    return eventos;
  },
  async obtener(id) {
    const e = await google("GET", `/${encodeURIComponent(id)}`);
    return !e || e.status === "cancelled" ? null : e;
  },
  crear: (e) => google("POST", "", e),
  async cambiar(id, e) {
    if (!(await google("PATCH", `/${encodeURIComponent(id)}`, e))) throw new Error("El evento ya no existe");
  },
  async borrar(id) {
    await google("DELETE", `/${encodeURIComponent(id)}`);
  },
};

// Modo demostración: citas en memoria, se pierden al reiniciar.
const global_ = globalThis as unknown as { citasDemo?: Map<string, Evento> };
const memoria = (global_.citasDemo ??= new Map());

const deDemo: Calendario = {
  async listar(desde, hasta, propiedad) {
    const [k, v] = propiedad?.split("=") ?? [];
    return [...memoria.values()].filter(
      (e) =>
        rangoDe(e).inicio < hasta && rangoDe(e).fin > desde && (!k || props(e)[k] === v),
    );
  },
  obtener: async (id) => memoria.get(id) ?? null,
  async crear(e) {
    const nuevo = { ...e, id: randomUUID(), created: new Date().toISOString() };
    memoria.set(nuevo.id, nuevo);
    return nuevo;
  },
  async cambiar(id, e) {
    memoria.set(id, { ...memoria.get(id)!, ...e });
  },
  async borrar(id) {
    memoria.delete(id);
  },
};

export const calendario = () => (esDemo() ? deDemo : deGoogle);
