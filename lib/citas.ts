import { createHmac, timingSafeEqual } from "node:crypto";
import { calendario, props, rangoDe, type Evento } from "./calendario.ts";
import { ajustes, secreto, type Ajustes } from "./ajustes.ts";
import { enDolares, pesosPorDolar } from "./cambio.ts";
import { conectado } from "./conexion.ts";
import { ErrorCita } from "./errores.ts";
import { fechaLocal, fechasReservables, horasLibres, instante, seCruzan, textoDia, textoHora } from "./horario.ts";
import { LINEA_COMISION, LINEA_FIJA, MINUTOS_PARA_PAGAR, type Desglose, type Servicio } from "./negocio.ts";
import { capturarOrden, crearOrden, ErrorPayPal, verOrden, type Orden } from "./paypal.ts";

// cobrando: PayPal está cobrando o no confirmó el cobro; ver revisarCobro.
// retenida: ya no se crea. Son restos de cuando la hora se apartaba al abrir PayPal.
export type Estado = "local" | "retenida" | "cobrando" | "pagada";
type Datos = { servicio: Servicio; inicio: string; nombre: string; telefono: string };
export type Cita = { servicio: string; inicio: string; nombre: string; pago: "local" | "pagado" | "revision"; desglose?: Desglose };

export const caducada = (e: Evento) => props(e).estado === "retenida" && Number(props(e).vence) < Date.now();

/** Eventos que ocupan el día. Limpia de paso las reservas sin pagar ya caducadas. */
async function eventosDelDia(fecha: string) {
  const cal = calendario;
  const activos: Evento[] = [];
  for (const e of await cal.listar(instante(fecha), instante(fecha, 1440))) {
    if (caducada(e)) await cal.borrar(e.id).catch((x) => console.error(x));
    else if (e.status !== "cancelled" && e.transparency !== "transparent") activos.push(e);
  }
  return activos;
}

export async function disponibilidad(servicioId: string, fecha: string) {
  const a = await ajustes();
  if (!fechasReservables(a.reglas.diasVisibles).includes(fecha)) throw new ErrorCita("datos", "Ese día no se puede reservar.", 400);
  const servicio = a.servicios.find((s) => s.id === servicioId);
  if (!servicio) throw sinServicio();
  const eventos = await eventosDelDia(fecha);
  return horasLibres(a, fecha, servicio.minutos, eventos.map(rangoDe));
}

const sinServicio = () =>
  new ErrorCita("servicio", "Ese servicio ya no está disponible. Recarga la página para ver los actuales.", 400);

function validar(cuerpo: unknown, servicios: Servicio[]): Datos {
  const c = (cuerpo ?? {}) as Record<string, unknown>;
  const servicio = servicios.find((s) => s.id === c.servicio);
  if (!servicio) throw sinServicio();
  const ms = typeof c.inicio === "string" ? Date.parse(c.inicio) : NaN;
  if (Number.isNaN(ms)) throw new ErrorCita("datos", "Elige una hora.", 400);
  const nombre = String(c.nombre ?? "").replace(/\s+/g, " ").trim();
  if (nombre.length < 2 || nombre.length > 60) throw new ErrorCita("datos", "Escribe tu nombre.", 400);
  let telefono = String(c.telefono ?? "").replace(/\D/g, "");
  if (telefono.length === 10) telefono = `1${telefono}`;
  if (telefono.length < 11 || telefono.length > 15)
    throw new ErrorCita("datos", "Escribe un teléfono de 10 dígitos, por ejemplo 829-555-0134.", 400);
  return { servicio, inicio: new Date(ms).toISOString(), nombre, telefono };
}

const TITULO: Record<Estado, string> = {
  local: "Paga en el local",
  retenida: "Pagando en línea",
  cobrando: "VERIFICAR PAGO en PayPal",
  pagada: "PAGADO",
};
const COLOR: Record<Estado, string> = { local: "6", retenida: "8", cobrando: "11", pagada: "10" };

function presentar(d: { servicio: Servicio; nombre: string; telefono: string }, estado: Estado, extra = "") {
  return {
    summary: `${d.servicio.nombre}: ${d.nombre} (${TITULO[estado]})`,
    description:
      `Cliente: ${d.nombre}\nWhatsApp: https://wa.me/${d.telefono}\nServicio: ${d.servicio.nombre}\n` +
      `Precio: RD$${d.servicio.dop}\nPago: ${TITULO[estado]}${extra}`,
    colorId: COLOR[estado],
  };
}

const ocupada = () => new ErrorCita("ocupada", "Esa hora acaba de ocuparse. Elige otra.");

/** Falla si la hora no está libre o el teléfono ya tiene demasiadas citas. */
async function comprobar(a: Ajustes, d: Datos) {
  const fecha = fechaLocal(Date.parse(d.inicio));
  if (!horasLibres(a, fecha, d.servicio.minutos, (await eventosDelDia(fecha)).map(rangoDe)).includes(d.inicio))
    throw ocupada();

  const suyas = await calendario.listar(Date.now(), Date.now() + 61 * 86_400_000, `telefono=${d.telefono}`);
  if (suyas.filter((e) => !caducada(e)).length >= a.reglas.maxCitas)
    throw new ErrorCita("limite", "Ya tienes varias citas pendientes con este teléfono. Escríbenos por WhatsApp.");
}

async function reservar(a: Ajustes, d: Datos, estado: Estado, pago?: { orden: string; usd: string; desglose: string }): Promise<Evento> {
  const cal = calendario;
  const fecha = fechaLocal(Date.parse(d.inicio));
  await comprobar(a, d);

  const mia = await cal.crear({
    ...presentar(d, estado, pago && `\nOrden: ${pago.orden}`),
    start: { dateTime: d.inicio },
    end: { dateTime: new Date(Date.parse(d.inicio) + d.servicio.minutos * 60_000).toISOString() },
    reminders: { useDefault: false, overrides: a.reglas.avisos.map((minutes) => ({ method: "popup", minutes })) },
    extendedProperties: {
      private: {
        estado,
        // Copia del servicio: el barbero puede cambiarlo después desde el panel.
        servicio: JSON.stringify(d.servicio),
        nombre: d.nombre,
        telefono: d.telefono,
        ...pago,
      },
    },
  });

  // Dos personas pudieron reservar a la vez: se queda la que se creó primero.
  const clave = (e: Evento) => `${e.created} ${e.id}`;
  let gano: boolean;
  try {
    const rango = rangoDe(mia);
    gano = !(await eventosDelDia(fecha)).some(
      (e) => e.id !== mia.id && seCruzan(rangoDe(e), rango) && clave(e) < clave(mia),
    );
  } catch (x) {
    await cal.borrar(mia.id).catch(() => {});
    throw x;
  }
  if (!gano) {
    await cal.borrar(mia.id);
    throw ocupada();
  }
  return mia;
}

export const servicioDe = (e: Evento): Servicio => JSON.parse(props(e).servicio);

const desgloseDe = (e: Evento): Desglose | undefined => (props(e).desglose ? JSON.parse(props(e).desglose) : undefined);

const resumen = (e: Evento, pago: Cita["pago"]): Cita => ({
  servicio: servicioDe(e).nombre,
  inicio: new Date(rangoDe(e).inicio).toISOString(),
  nombre: props(e).nombre,
  pago,
  desglose: desgloseDe(e),
});

/** Cita que se paga en el local. */
export async function citaDirecta(cuerpo: unknown): Promise<Cita> {
  const a = await ajustes();
  return resumen(await reservar(a, validar(cuerpo, a.servicios), "local"), "local");
}

/** ID público de PayPal si se puede pagar en línea. */
export const pagoEnLinea = (a: Ajustes) => (conectado(a) && a.paypal?.activo ? a.paypal.clientId : null);

// Lo que el cliente quiere reservar viaja firmado en su navegador hasta que paga:
// abrir PayPal no toca el calendario.
type Reserva = { orden: string; desglose: Desglose; vence: number; datos: Datos };
const firma = (texto: string) => createHmac("sha256", secreto("reserva")).update(texto).digest();

function sellar(r: Reserva) {
  const texto = Buffer.from(JSON.stringify(r)).toString("base64url");
  return `${texto}.${firma(texto).toString("base64url")}`;
}

function abrir(cuerpo: unknown): Reserva {
  const { orden, reserva } = (cuerpo ?? {}) as Record<string, unknown>;
  const [texto, sello = ""] = typeof reserva === "string" ? reserva.split(".") : [""];
  const dada = Buffer.from(sello, "base64url");
  const buena = firma(texto);
  if (dada.length === buena.length && timingSafeEqual(dada, buena)) {
    const r: Reserva = JSON.parse(Buffer.from(texto, "base64url").toString());
    if (r.orden === orden) return r;
  }
  throw new ErrorCita("datos", "No se hizo ningún cobro. Recarga la página y reserva otra vez.", 400);
}

/** Crea la orden de PayPal con el precio del servidor, en dólares y con la comisión. La cita se crea al cobrar. */
export async function iniciarPago(cuerpo: unknown): Promise<{ orden: string; reserva: string }> {
  const a = await ajustes();
  if (!pagoEnLinea(a)) throw new ErrorCita("sin-paypal", "El pago en línea no está disponible.", 503);
  const datos = validar(cuerpo, a.servicios);
  await comprobar(a, datos);
  const desglose = enDolares(datos.servicio.dop, await pesosPorDolar());
  const { id } = await crearOrden(
    datos.servicio.nombre,
    `${datos.servicio.nombre}, ${textoDia(datos.inicio)} ${textoHora(datos.inicio)}`,
    desglose,
  );
  return { orden: id, reserva: sellar({ orden: id, desglose, vence: Date.now() + MINUTOS_PARA_PAGAR * 60_000, datos }) };
}

const cobroDe = (o: Orden) => o.purchase_units[0]?.payments?.captures?.[0];
const fallido = (estado?: string) => estado === "DECLINED" || estado === "FAILED";

const lineas = (d?: Desglose) =>
  d ? `\nServicio: US$${d.precio}\n${LINEA_COMISION}: US$${d.comision}\n${LINEA_FIJA}` : "";

const marcarPagada = (e: Evento, cobro: string) =>
  calendario.cambiar(e.id, {
    ...presentar(
      { servicio: servicioDe(e), nombre: props(e).nombre, telefono: props(e).telefono },
      "pagada",
      ` US$${props(e).usd}${lineas(desgloseDe(e))}\nOrden: ${props(e).orden}\nTransacción: ${cobro}`,
    ),
    extendedProperties: { private: { ...props(e), estado: "pagada" } },
  });

/** El cliente aprobó el pago: se cobra y la cita solo se queda si PayPal no lo rechaza. */
export async function confirmarPago(cuerpo: unknown): Promise<Cita> {
  const cal = calendario;
  const { orden: ordenId, desglose, vence, datos } = abrir(cuerpo);
  const orden = await verOrden(ordenId);
  const dia = instante(fechaLocal(Date.parse(datos.inicio)));
  let e = (await cal.listar(dia, dia + 86_400_000, `orden=${ordenId}`)).find((x) => x.status !== "cancelled");
  if (e && props(e).estado === "pagada") return resumen(e, "pagado");
  if (!e) {
    if (orden.status === "COMPLETED")
      throw new ErrorCita("sin-confirmar", "Ese pago ya se hizo, pero la cita no está en la agenda. No pagues otra vez y escríbenos por WhatsApp.");
    if (vence < Date.now())
      throw new ErrorCita("caducada", "Se acabó el tiempo para pagar y no se hizo ningún cobro. Elige la hora otra vez.");
    const monto = orden.purchase_units[0]?.amount;
    if (monto?.currency_code !== "USD" || monto.value !== desglose?.total)
      throw new ErrorCita("importe", "El importe no coincide. No se hizo ningún cobro.", 400);
    // La hora se ocupa justo antes de cobrar: así dos clientes no pagan la misma
    // y nadie paga sin cita si Google falla.
    e = await reservar(await ajustes(), datos, "cobrando", { orden: ordenId, usd: desglose.total, desglose: JSON.stringify(desglose) }).catch((x) => {
      if (x instanceof ErrorCita && x.codigo === "ocupada")
        throw new ErrorCita("ocupada", "Esa hora se ocupó mientras pagabas. No se hizo ningún cobro: elige otra.");
      throw x;
    });
  }
  const { id } = e;
  // Si no se pudiera borrar, revisarCobro lo quita más tarde.
  const soltar = () => cal.borrar(id).catch((x) => console.error(x));

  let final: Orden;
  try {
    final = orden.status === "COMPLETED" ? orden : await capturarOrden(ordenId);
  } catch (x) {
    const rechazo = x instanceof ErrorPayPal && x.estado >= 400 && x.estado < 500 && x.problema !== "ORDER_ALREADY_CAPTURED";
    if (rechazo) {
      await soltar();
      if (x.problema === "INSTRUMENT_DECLINED")
        throw new ErrorCita("rechazado", "PayPal rechazó ese método de pago. Prueba con otro.", 402);
      console.error(x);
      throw new ErrorCita("no-cobrado", "PayPal no pudo completar el pago y no se hizo ningún cobro.", 402);
    }
    // PayPal no contestó bien: puede que sí haya cobrado, así que se le pregunta.
    console.error(x);
    const ahora = await verOrden(ordenId).catch(() => null);
    if (!ahora || !cobroDe(ahora))
      throw new ErrorCita(
        "sin-confirmar",
        "No pudimos confirmar el pago. Tu hora está guardada: no pagues otra vez y escríbenos por WhatsApp.",
        502,
      );
    final = ahora;
  }

  const cobro = cobroDe(final);
  if (cobro?.status === "COMPLETED") {
    // Ya está cobrado: si Google falla aquí, revisarCobro lo marca más tarde.
    await marcarPagada(e, cobro.id).catch((x) => console.error(x));
    return resumen(e, "pagado");
  }
  if (fallido(cobro?.status)) {
    await soltar();
    throw new ErrorCita("rechazado", "PayPal rechazó ese método de pago. Prueba con otro.", 402);
  }
  return resumen(e, "revision");
}

const edad = (e: Evento) => Date.now() - Date.parse(e.created ?? "");
/** PayPal está cobrando en este momento. */
export const enCurso = (e: Evento) => props(e).estado === "cobrando" && edad(e) < 2 * 60_000;

/** Aclara con PayPal un cobro que quedó en duda. Devuelve true si cambió la cita. */
export async function revisarCobro(e: Evento): Promise<boolean> {
  if (props(e).estado !== "cobrando" || enCurso(e)) return false;
  try {
    const cobro = cobroDe(await verOrden(props(e).orden));
    if (cobro?.status === "COMPLETED") await marcarPagada(e, cobro.id);
    // Sin cobro y con el plazo para pagar ya vencido, nadie puede cobrarla.
    else if (fallido(cobro?.status) || (!cobro && edad(e) > (MINUTOS_PARA_PAGAR + 5) * 60_000)) await calendario.borrar(e.id);
    else return false;
    return true;
  } catch (x) {
    console.error(x); // Ante la duda, la cita se queda como "VERIFICAR PAGO".
    return false;
  }
}

export async function responder(f: () => Promise<object>) {
  try {
    return Response.json(await f(), { headers: { "Cache-Control": "no-store" } });
  } catch (x) {
    if (x instanceof ErrorCita) return Response.json({ codigo: x.codigo, error: x.message }, { status: x.estado });
    console.error(x);
    return Response.json(
      { codigo: "interno", error: "Algo falló de nuestro lado. Inténtalo otra vez o escríbenos por WhatsApp." },
      { status: 500 },
    );
  }
}

export async function leerCuerpo(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ErrorCita("datos", "Solicitud no válida.", 400);
  }
}
