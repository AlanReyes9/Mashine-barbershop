// Tipos y valores iniciales. Todo esto se cambia desde el panel (/admin).

export type Servicio = {
  id: string;
  nombre: string;
  minutos: number;
  /** Precio en pesos. Para PayPal se convierte a dólares al pagar (lib/cambio.ts). */
  dop: number;
};
/** Apertura y cierre en minutos desde medianoche. null: ese día no se abre. */
export type Turno = [abre: number, cierra: number];
export type Horario = (Turno | null)[];
export type Reglas = {
  /** Cada cuántos minutos puede empezar una cita. */
  intervalo: number;
  /** Antelación mínima para reservar, en minutos. */
  antelacion: number;
  /** Días hacia adelante que se pueden reservar, contando hoy. */
  diasVisibles: number;
  /** Citas próximas que puede tener un mismo teléfono. */
  maxCitas: number;
  /** Avisos en el teléfono del barbero, en minutos antes de cada cita. */
  avisos: number[];
};
export type Contacto = { telefono: string; instagram: string; direccion: string };
export type Textos = { lema: string; versiculo: string; cita: string };

/** Lo que cualquiera puede ver. */
export type Web = {
  contacto: Contacto;
  textos: Textos;
  /** Índice 0 = domingo. */
  horario: Horario;
  /** Fechas con un horario distinto al de la semana, por AAAA-MM-DD. */
  especiales: Record<string, Turno>;
  reglas: Reglas;
  servicios: Servicio[];
  /** Fotos de la portada: de /public/fotos o subidas desde el panel. */
  fotos: string[];
};

const h = (abre: number, cierra: number): Turno => [abre * 60, cierra * 60];

export const INICIAL: Web = {
  contacto: { telefono: "829-348-0152", instagram: "miguel_duran02", direccion: "" },
  textos: {
    lema: "Reserva tu corte en un minuto, elige tu hora y llega directo a la silla.",
    versiculo:
      "No temas, porque yo estoy contigo; no te angusties, porque yo soy tu Dios. Te fortaleceré y te ayudaré; te sostendré con la diestra de mi justicia.",
    cita: "Isaías 41:10",
  },
  horario: [h(10, 22), h(10, 21), h(18, 22), h(18, 22), h(18, 22), h(10, 21), h(10, 22)],
  especiales: {},
  reglas: { intervalo: 30, antelacion: 30, diasVisibles: 14, maxCitas: 3, avisos: [60, 10] },
  servicios: [],
  fotos: ["silla.webp", "herramientas.webp", "corte.webp"],
};

/** Meses que se pueden organizar desde el panel. */
export const MESES_PANEL = 6;
/** Minutos que se guarda la hora mientras el cliente paga por PayPal. */
export const MINUTOS_PARA_PAGAR = 30;
export const MAX_SERVICIOS = 30;
export const MAX_FOTOS = 8;

/** Comisión de PayPal que se suma al pagar en línea, sobre el precio ya en dólares. */
export const COMISION = { porciento: 5.4, fija: 0.3 };
export const LINEA_COMISION = `Comisión de PayPal ${COMISION.porciento.toFixed(2)}%`;
export const LINEA_FIJA = `Cargo fijo USD $${COMISION.fija.toFixed(2)}`;
/** Lo que se cobra en línea, en dólares. */
export type Desglose = { precio: string; comision: string; fija: string; total: string };

/** Número con código de país, para enlaces de WhatsApp. */
export function numeroCompleto(telefono: string) {
  const n = telefono.replace(/\D/g, "");
  return n.length === 10 ? `1${n}` : n;
}
export const urlFoto = (f: string) => (f.includes(".") ? `/fotos/${f}` : `/api/fotos/${f}`);
