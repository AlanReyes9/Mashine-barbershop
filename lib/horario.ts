import type { Horario, Turno, Web } from "./negocio.ts";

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

export function fechasReservables(dias: number, ahora = Date.now()): string[] {
  return Array.from({ length: dias }, (_, i) => fechaLocal(ahora + i * 1440 * MIN));
}

export const seCruzan = (a: Rango, b: Rango) => a.inicio < b.fin && b.inicio < a.fin;

/** Horario de una fecha: el especial, si lo tiene, o el de ese día de la semana. */
export const turnoDe = (web: Pick<Web, "horario" | "especiales">, fecha: string): Turno | null =>
  web.especiales[fecha] ?? web.horario[diaSemana(fecha)];

/** Horas de inicio libres (ISO) para un día. */
export function horasLibres(web: Pick<Web, "horario" | "especiales" | "reglas">, fecha: string, minutos: number, ocupados: Rango[], ahora = Date.now()): string[] {
  const { intervalo, antelacion, diasVisibles } = web.reglas;
  const turno = turnoDe(web, fecha);
  if (!turno || !fechasReservables(diasVisibles, ahora).includes(fecha)) return [];
  const [abre, cierra] = turno;
  const libres: string[] = [];
  for (let m = abre; m + minutos <= cierra; m += intervalo) {
    const rango = { inicio: instante(fecha, m), fin: instante(fecha, m + minutos) };
    if (rango.inicio < ahora + antelacion * MIN) continue;
    if (ocupados.some((o) => seCruzan(o, rango))) continue;
    libres.push(new Date(rango.inicio).toISOString());
  }
  return libres;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export function estadoLocal(web: Pick<Web, "horario" | "especiales">, ahora = Date.now()) {
  const hoy = fechaLocal(ahora);
  const minuto = Math.floor((ahora - instante(hoy)) / MIN);
  const d = diaSemana(hoy);
  const turno = turnoDe(web, hoy);
  if (turno && minuto >= turno[0] && minuto < turno[1])
    return { abierto: true, texto: `Abierto hasta las ${hora(turno[1])}` };
  for (let i = 0; i <= 7; i++) {
    const proximo = turnoDe(web, sumarDias(hoy, i));
    if (!proximo || (i === 0 && minuto >= proximo[0])) continue;
    const cuando = i === 0 ? "hoy" : i === 1 ? "mañana" : `el ${DIAS[(d + i) % 7]}`;
    return { abierto: false, texto: `Cerrado, abre ${cuando} a las ${hora(proximo[0])}` };
  }
  return { abierto: false, texto: "Cerrado" };
}

/** 1110 -> "6:30 p. m." */
export const hora = (m: number) =>
  `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m % 1440 < 720 ? "a." : "p."}\u00a0m.`;

export const horasDe = (t: Turno) => `${hora(t[0])} a ${hora(t[1])}`;

/** Junta los días seguidos con el mismo horario, de lunes a domingo. */
export function resumenHorario(horario: Horario) {
  const filas: { dias: number[]; nombre: string; horas: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const horas = horario[d] ? horasDe(horario[d]) : "Cerrado";
    const ultima = filas.at(-1);
    if (ultima?.horas === horas) ultima.dias.push(d);
    else filas.push({ dias: [d], nombre: "", horas });
  }
  for (const f of filas) {
    const [a, b] = [DIAS[f.dias[0]], DIAS[f.dias.at(-1)!]];
    const n = f.dias.length === 1 ? a : f.dias.length === 2 ? `${a} y ${b}` : `${a} a ${b}`;
    f.nombre = n[0].toUpperCase() + n.slice(1);
  }
  return filas;
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-DO", { timeZone: ZONA, ...o });
const fHora = fmt({ hour: "numeric", minute: "2-digit", hour12: true });
const fDia = fmt({ weekday: "long", day: "numeric", month: "long" });
export const textoHora = (iso: string) => fHora.format(new Date(iso));
export const textoDia = (iso: string) => fDia.format(new Date(iso));
