// Datos de la barbería. Todo lo que Miguel puede querer cambiar está aquí.

export const NEGOCIO = {
  nombre: "The Mashine Barbershop",
  telefono: "829-348-0152",
  whatsapp: "18293480152",
  instagram: "miguel_duran02",
};

export type Servicio = {
  id: string;
  nombre: string;
  minutos: number;
  /** Precio en pesos, el que se paga en el local. */
  dop: number;
  /** Precio en dólares: PayPal no procesa pesos dominicanos. */
  usd: number;
};

// EJEMPLOS, solo para que la web no salga vacía. Los de verdad se ponen en /admin.
// Mientras se usen estos, la web lo avisa y no cobra dinero real.
export const SERVICIOS_EJEMPLO: Servicio[] = [
  { id: "corte", nombre: "Corte", minutos: 30, dop: 500, usd: 9 },
  { id: "corte-barba", nombre: "Corte y barba", minutos: 60, dop: 800, usd: 14 },
  { id: "barba", nombre: "Barba", minutos: 30, dop: 350, usd: 6 },
  { id: "nino", nombre: "Corte de niño", minutos: 30, dop: 400, usd: 7 },
];

/** Horario por día de la semana (0 = domingo), en horas de 24. */
export const HORARIO: Record<number, [abre: number, cierra: number]> = {
  0: [10, 22],
  1: [10, 21],
  2: [18, 22],
  3: [18, 22],
  4: [18, 22],
  5: [10, 21],
  6: [10, 22],
};

/** Cada cuántos minutos puede empezar una cita. */
export const INTERVALO = 30;
/** Antelación mínima para reservar, en minutos. */
export const ANTELACION = 30;
/** Días hacia adelante que se pueden reservar, contando hoy. */
export const DIAS_VISIBLES = 14;
/** Avisos del teléfono, en minutos antes de cada cita (máximo 5). */
export const AVISOS = [60, 10];
/** Meses que se pueden organizar desde el panel. */
export const MESES_PANEL = 6;
/** Minutos que se guarda la hora mientras el cliente paga por PayPal. */
export const MINUTOS_PARA_PAGAR = 15;
/** Citas próximas que puede tener un mismo teléfono. */
export const MAX_CITAS_POR_TELEFONO = 3;
