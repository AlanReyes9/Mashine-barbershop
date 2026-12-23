import { ANTELACION, DIAS_VISIBLES, HORARIO, INTERVALO } from "./negocio.ts";

export const ZONA = "America/Santo_Domingo";
// República Dominicana no cambia de hora: siempre UTC-4.
const DESFASE = "-04:00";
const MIN = 60_000;

export type Rango = { inicio: number; fin: number };

/** Fecha (AAAA-MM-DD) en la barbería para un instante dado. */
export const fechaLocal = (ms: number) => new Date(ms - 240 * MIN).toISOString().slice(0, 10);

/** Instante de una fecha y minuto del día en la barbería. */
export const instante = (fecha: string, minuto = 0) =>
  Date.parse(`${fecha}T00:00:00${DESFASE}`) + minuto * MIN;

export const sumarDias = (fecha: string, n: number) =>
  new Date(Date.parse(`${fecha}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();

export function fechasReservables(ahora = Date.now()): string[] {
  return Array.from({ length: DIAS_VISIBLES }, (_, i) => fechaLocal(ahora + i * 1440 * MIN));
}

export const seCruzan = (a: Rango, b: Rango) => a.inicio < b.fin && b.inicio < a.fin;

/** Horas de inicio libres (ISO) para un día. */
export function horasLibres(fecha: string, minutos: number, ocupados: Rango[], ahora = Date.now()): string[] {
  if (!fechasReservables(ahora).includes(fecha)) return [];
  const [abre, cierra] = HORARIO[diaSemana(fecha)];
  const libres: string[] = [];
  for (let m = abre * 60; m + minutos <= cierra * 60; m += INTERVALO) {
    const rango = { inicio: instante(fecha, m), fin: instante(fecha, m + minutos) };
    if (rango.inicio < ahora + ANTELACION * MIN) continue;
    if (ocupados.some((o) => seCruzan(o, rango))) continue;
    libres.push(new Date(rango.inicio).toISOString());
  }
  return libres;
}

export function estadoLocal(ahora = Date.now()) {
  const hoy = fechaLocal(ahora);
  const [abre, cierra] = HORARIO[diaSemana(hoy)];
  if (ahora < instante(hoy, abre * 60)) return { abierto: false, texto: `Cerrado, abre hoy a las ${hora(abre)}` };
  if (ahora < instante(hoy, cierra * 60)) return { abierto: true, texto: `Abierto hasta las ${hora(cierra)}` };
  const [manana] = HORARIO[(diaSemana(hoy) + 1) % 7];
  return { abierto: false, texto: `Cerrado, abre mañana a las ${hora(manana)}` };
}

/** 18 -> "6:00 p. m." */
export const hora = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "a." : "p."}\u00a0m.`;

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-DO", { timeZone: ZONA, ...o });
const fHora = fmt({ hour: "numeric", minute: "2-digit", hour12: true });
const fDia = fmt({ weekday: "long", day: "numeric", month: "long" });
export const textoHora = (iso: string) => fHora.format(new Date(iso));
export const textoDia = (iso: string) => fDia.format(new Date(iso));
