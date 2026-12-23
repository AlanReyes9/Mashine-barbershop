import { calendario, props, rangoDe, type Evento } from "./calendario.ts";
import { caducada, ErrorCita, exigirCalendario, servicioDe, type Estado } from "./citas.ts";
import { diaSemana, fechaLocal, fechasReservables, instante, sumarDias } from "./horario.ts";
import { catalogo, type Catalogo } from "./servicios.ts";
import { HORARIO, MESES_PANEL } from "./negocio.ts";

// Un día no laborable es un evento de día completo en Google Calendar.
// "panel": puesto desde /admin. "calendario": un evento propio que cubre todo el horario.
export type Origen = "panel" | "calendario";
export type CitaPanel = { id: string; inicio: string; servicio: string; nombre: string; telefono: string; estado: Estado };
export type Agenda = { hoy: string; hasta: string; cerrados: Record<string, Origen>; citas: CitaPanel[]; catalogo: Catalogo };

const LIBRE = "libre";
const ultimoDia = () => sumarDias(fechaLocal(Date.now()), MESES_PANEL * 30);

function cerradosEn(eventos: Evento[], fechas: string[]) {
  const cerrados: Record<string, Origen> = {};
  const bloqueos = eventos.filter((e) => e.status !== "cancelled" && e.transparency !== "transparent" && !props(e).estado);
  for (const f of fechas) {
    const [abre, cierra] = HORARIO[diaSemana(f)];
    for (const e of bloqueos) {
      const r = rangoDe(e);
      if (r.inicio > instante(f, abre * 60) || r.fin < instante(f, cierra * 60)) continue;
      if (props(e).tipo === LIBRE) cerrados[f] = "panel";
      else cerrados[f] ??= "calendario";
    }
  }
  return cerrados;
}

/** Días cerrados entre los que el cliente puede reservar. */
export async function diasCerrados(): Promise<string[]> {
  exigirCalendario();
  const fechas = fechasReservables();
  const eventos = await calendario().listar(instante(fechas[0]), instante(fechas.at(-1)!, 1440));
  return Object.keys(cerradosEn(eventos, fechas));
}

export async function agenda(): Promise<Agenda> {
  exigirCalendario();
  const hoy = fechaLocal(Date.now());
  const hasta = ultimoDia();
  const [eventos, servicios] = await Promise.all([
    calendario().listar(instante(hoy), instante(hasta, 1440)),
    catalogo(),
  ]);
  const fechas: string[] = [];
  for (let f = hoy; f <= hasta; f = sumarDias(f, 1)) fechas.push(f);
  const citas = eventos
    .filter((e) => e.status !== "cancelled" && props(e).estado && !caducada(e) && rangoDe(e).fin > Date.now())
    .map((e) => ({
      id: e.id,
      inicio: new Date(rangoDe(e).inicio).toISOString(),
      servicio: servicioDe(e).nombre,
      nombre: props(e).nombre,
      telefono: props(e).telefono,
      estado: props(e).estado as Estado,
    }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  return { hoy, hasta, cerrados: cerradosEn(eventos, fechas), citas, catalogo: servicios };
}

export async function cambiarDia(cuerpo: unknown) {
  exigirCalendario();
  const { fecha, cerrado } = (cuerpo ?? {}) as { fecha?: unknown; cerrado?: unknown };
  if (
    typeof fecha !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(fecha) ||
    typeof cerrado !== "boolean" ||
    fecha < fechaLocal(Date.now()) ||
    fecha > ultimoDia() ||
    Number.isNaN(Date.parse(fecha)) ||
    new Date(fecha).toISOString().slice(0, 10) !== fecha
  )
    throw new ErrorCita("datos", "Esa fecha no se puede cambiar.", 400);

  const cal = calendario();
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
      start: { date: fecha },
      end: { date: sumarDias(fecha, 1) },
      extendedProperties: { private: { tipo: LIBRE } },
    });
}
