import { randomUUID } from "node:crypto";
import { accessToken, modo } from "./conexion.ts";
import { sinCalendario } from "./errores.ts";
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
  /** Avisos en el teléfono del barbero, en minutos antes de la cita. */
  reminders?: { useDefault: boolean; overrides?: { method: "popup" | "email"; minutes: number }[] };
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

/** Devuelve null si el evento ya no existe. */
async function google(metodo: string, ruta: string, cuerpo?: object) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: cuerpo && JSON.stringify(cuerpo),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  // Solo en rutas de un evento: un 404 al listar o crear es un fallo de verdad.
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

/** El de la cuenta de Google conectada o, sin ella, el de demostración. */
async function activo() {
  const m = await modo();
  if (m === "nada") throw sinCalendario();
  return m === "demo" ? deDemo : deGoogle;
}

const elActivo: Calendario = {
  listar: async (...a) => (await activo()).listar(...a),
  obtener: async (...a) => (await activo()).obtener(...a),
  crear: async (...a) => (await activo()).crear(...a),
  cambiar: async (...a) => (await activo()).cambiar(...a),
  borrar: async (...a) => (await activo()).borrar(...a),
};
export const calendario = () => elActivo;
