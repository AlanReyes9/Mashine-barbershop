import { calendario, props, rangoDe, type Evento } from "./calendario.ts";
import { caducada, enCurso, revisarCobro, servicioDe, type Estado } from "./citas.ts";
import { ErrorCita } from "./errores.ts";
import { fechaLocal, fechasReservables, instante, sumarDias, turnoDe } from "./horario.ts";
import { ajustes, type Ajustes } from "./ajustes.ts";
import { MESES_PANEL } from "./negocio.ts";
import { fechaPanel } from "./validar.ts";

// Un día no laborable es un evento de día completo en Google Calendar.
// "panel": puesto desde /admin. "calendario": un evento propio que cubre todo el horario.
// "horario": ese día de la semana no se abre.
export type Origen = "panel" | "calendario" | "horario";
export type CitaPanel = { id: string; inicio: string; servicio: string; nombre: string; telefono: string; estado: Estado };
export type Agenda = { hoy: string; hasta: string; cerrados: Record<string, Origen>; citas: CitaPanel[] };

const LIBRE = "libre";
const ultimoDia = () => sumarDias(fechaLocal(Date.now()), MESES_PANEL * 30);

function cerradosEn(a: Ajustes, eventos: Evento[], fechas: string[]) {
  const cerrados: Record<string, Origen> = {};
  const bloqueos = eventos.filter((e) => e.status !== "cancelled" && e.transparency !== "transparent" && !props(e).estado);
  for (const f of fechas) {
    const turno = turnoDe(a, f);
    if (!turno) {
      cerrados[f] = "horario";
      continue;
    }
    for (const e of bloqueos) {
      const r = rangoDe(e);
      if (r.inicio > instante(f, turno[0]) || r.fin < instante(f, turno[1])) continue;
      if (props(e).tipo === LIBRE) cerrados[f] = "panel";
      else cerrados[f] ??= "calendario";
    }
  }
  return cerrados;
}

/** Días cerrados entre los que el cliente puede reservar. */
export async function diasCerrados(): Promise<string[]> {
  const a = await ajustes();
  const fechas = fechasReservables(a.reglas.diasVisibles);
  const eventos = await calendario.listar(instante(fechas[0]), instante(fechas.at(-1)!, 1440));
  return Object.keys(cerradosEn(a, eventos, fechas));
}

export async function agenda(): Promise<Agenda> {
  const hoy = fechaLocal(Date.now());
  const hasta = ultimoDia();
  const a = await ajustes();
  const leer = () => calendario.listar(instante(hoy), instante(hasta, 1440));
  let eventos = await leer();
  // Pagos que quedaron en duda, y restos de reservas que nunca se pagaron.
  const cambios = await Promise.all(
    eventos.map((e) =>
      caducada(e) ? calendario.borrar(e.id).then(() => true, (x) => (console.error(x), false)) : revisarCobro(e),
    ),
  );
  if (cambios.includes(true)) eventos = await leer();
  const fechas: string[] = [];
  for (let f = hoy; f <= hasta; f = sumarDias(f, 1)) fechas.push(f);
  const citas = eventos
    .filter((e) => e.status !== "cancelled" && props(e).estado && props(e).estado !== "retenida" && !enCurso(e) && rangoDe(e).fin > Date.now())
    .map((e) => ({
      id: e.id,
      inicio: new Date(rangoDe(e).inicio).toISOString(),
      servicio: servicioDe(e).nombre,
      nombre: props(e).nombre,
      telefono: props(e).telefono,
      estado: props(e).estado as Estado,
    }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  return { hoy, hasta, cerrados: cerradosEn(a, eventos, fechas), citas };
}

/** Borra una cita y libera la hora. No toca otros eventos del calendario ni devuelve pagos. */
export async function eliminarCita(cuerpo: unknown) {
  const { id } = (cuerpo ?? {}) as { id?: unknown };
  if (typeof id !== "string" || !id) throw new ErrorCita("datos", "Elige una cita.", 400);
  const e = await calendario.obtener(id);
  if (!e) return; // Ya la borraron, aquí o en Google Calendar.
  if (!props(e).estado) throw new ErrorCita("datos", "Eso no es una cita de la web. Bórralo en Google Calendar.", 400);
  if (enCurso(e)) throw new ErrorCita("cobrando", "PayPal está cobrando esa cita ahora mismo. Espera dos minutos.");
  await calendario.borrar(id);
}

export async function cambiarDia(cuerpo: unknown) {
  const { fecha: dada, cerrado } = (cuerpo ?? {}) as { fecha?: unknown; cerrado?: unknown };
  const fecha = fechaPanel(dada);
  if (typeof cerrado !== "boolean") throw new ErrorCita("datos", "Esa fecha no se puede cambiar.", 400);

  const cal = calendario;
  const puestos = (await cal.listar(instante(fecha), instante(fecha, 1440), `tipo=${LIBRE}`)).filter(
    (e) => e.start.date === fecha,
  );
  if (!cerrado) for (const e of puestos) await cal.borrar(e.id);
  else if (!puestos.length)
    await cal.crear({
      summary: "No laborable",
      description: "Puesto desde el panel de la web. Ese día no se puede reservar.",
      colorId: "8",
      transparency: "opaque",
      reminders: { useDefault: false },
      start: { date: fecha },
      end: { date: sumarDias(fecha, 1) },
      extendedProperties: { private: { tipo: LIBRE } },
    });
}
