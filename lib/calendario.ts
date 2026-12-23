import { accessToken } from "./conexion.ts";
import { instante, type Rango } from "./horario.ts";

// Las citas viven solo en Google Calendar: lo que esté ocupado ahí no se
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

export const calendario: Calendario = {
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
