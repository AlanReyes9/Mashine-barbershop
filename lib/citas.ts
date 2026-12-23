import { calendario, esDemo, hayCalendario, props, rangoDe, type Evento } from "./calendario.ts";
import { fechaLocal, fechasReservables, horasLibres, instante, seCruzan, textoDia, textoHora } from "./horario.ts";
import { MAX_CITAS_POR_TELEFONO, MINUTOS_PARA_PAGAR, type Servicio } from "./negocio.ts";
import { capturarOrden, crearOrden, ErrorPayPal, hayPayPal, verOrden, type Orden } from "./paypal.ts";
import { catalogo } from "./servicios.ts";

/** Error con un mensaje que se le puede mostrar al cliente. */
export class ErrorCita extends Error {
  codigo: string;
  estado: number;
  constructor(codigo: string, mensaje: string, estado = 409) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
  }
}

// retenida: esperando PayPal, caduca sola. cobrando: cobro sin confirmar, NO caduca.
export type Estado = "local" | "retenida" | "cobrando" | "pagada";
type Datos = { servicio: Servicio; inicio: string; nombre: string; telefono: string };
export type Cita = { servicio: string; inicio: string; nombre: string; pago: "local" | "pagado" | "revision" };

export const caducada = (e: Evento, margen = 0) =>
  props(e).estado === "retenida" && Number(props(e).vence) < Date.now() + margen;

export function exigirCalendario() {
  if (!hayCalendario())
    throw new ErrorCita("sin-calendario", "Las reservas en línea no están disponibles. Escríbenos por WhatsApp.", 503);
}

/** Eventos que ocupan el día. Limpia de paso las reservas sin pagar ya caducadas. */
async function eventosDelDia(fecha: string) {
  const cal = calendario();
  const activos: Evento[] = [];
  for (const e of await cal.listar(instante(fecha), instante(fecha, 1440))) {
    if (caducada(e)) await cal.borrar(e.id).catch((x) => console.error(x));
    else if (e.status !== "cancelled" && e.transparency !== "transparent") activos.push(e);
  }
  return activos;
}

export async function disponibilidad(servicioId: string, fecha: string) {
  exigirCalendario();
  if (!fechasReservables().includes(fecha)) throw new ErrorCita("datos", "Ese día no se puede reservar.", 400);
  const [{ servicios }, eventos] = await Promise.all([catalogo(), eventosDelDia(fecha)]);
  const servicio = servicios.find((s) => s.id === servicioId);
  if (!servicio) throw sinServicio();
  return horasLibres(fecha, servicio.minutos, eventos.map(rangoDe));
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
      `Precio: RD$${d.servicio.dop} / US$${d.servicio.usd}\nPago: ${TITULO[estado]}${extra}`,
    colorId: COLOR[estado],
  };
}

async function reservar(d: Datos, estado: Estado): Promise<Evento> {
  exigirCalendario();
  const cal = calendario();
  const fecha = fechaLocal(Date.parse(d.inicio));
  const ocupada = () => new ErrorCita("ocupada", "Esa hora acaba de ocuparse. Elige otra.");

  if (!horasLibres(fecha, d.servicio.minutos, (await eventosDelDia(fecha)).map(rangoDe)).includes(d.inicio))
    throw ocupada();

  const suyas = await cal.listar(Date.now(), Date.now() + 40 * 86_400_000, `telefono=${d.telefono}`);
  if (suyas.filter((e) => !caducada(e)).length >= MAX_CITAS_POR_TELEFONO)
    throw new ErrorCita("limite", "Ya tienes varias citas pendientes con este teléfono. Escríbenos por WhatsApp.");

  const mia = await cal.crear({
    ...presentar(d, estado),
    start: { dateTime: d.inicio },
    end: { dateTime: new Date(Date.parse(d.inicio) + d.servicio.minutos * 60_000).toISOString() },
    extendedProperties: {
      private: {
        estado,
        // Copia del servicio: el barbero puede cambiarlo después desde el panel.
        servicio: JSON.stringify(d.servicio),
        nombre: d.nombre,
        telefono: d.telefono,
        vence: String(Date.now() + MINUTOS_PARA_PAGAR * 60_000),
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

const resumen = (e: Evento, pago: Cita["pago"]): Cita => ({
  servicio: servicioDe(e).nombre,
  inicio: new Date(rangoDe(e).inicio).toISOString(),
  nombre: props(e).nombre,
  pago,
});

/** Cita que se paga en el local. En modo demostración también simula el pago por PayPal. */
export async function citaDirecta(cuerpo: unknown): Promise<Cita> {
  const simulaPago = esDemo() && (cuerpo as { pago?: string })?.pago !== "local";
  const e = await reservar(validar(cuerpo, (await catalogo()).servicios), simulaPago ? "pagada" : "local");
  return resumen(e, simulaPago ? "pagado" : "local");
}

/** Guarda la hora y crea la orden de PayPal con el precio del servidor. */
export async function iniciarPago(cuerpo: unknown): Promise<string> {
  const { servicios, ejemplo } = await catalogo();
  if (esDemo() || !hayPayPal(ejemplo)) throw new ErrorCita("sin-paypal", "El pago en línea no está disponible.", 503);
  const d = validar(cuerpo, servicios);
  const e = await reservar(d, "retenida");
  const usd = d.servicio.usd.toFixed(2);
  try {
    const orden = await crearOrden(e.id, `${d.servicio.nombre}, ${textoDia(d.inicio)} ${textoHora(d.inicio)}`, usd);
    await calendario().cambiar(e.id, { extendedProperties: { private: { ...props(e), orden: orden.id, usd } } });
    return orden.id;
  } catch (x) {
    await calendario().borrar(e.id).catch(() => {});
    throw x;
  }
}

async function citaDeOrden(orden: Orden) {
  const id = orden.purchase_units[0]?.custom_id;
  const e = id ? await calendario().obtener(id) : null;
  // La orden debe ser la que creó el servidor: el client-id es público y
  // cualquiera podría crear otra con el importe que quiera.
  return e && props(e).orden === orden.id ? e : null;
}

export async function confirmarPago(ordenId: string): Promise<Cita> {
  exigirCalendario();
  const cal = calendario();
  const orden = await verOrden(ordenId);
  const e = await citaDeOrden(orden);
  if (e && props(e).estado === "pagada") return resumen(e, "pagado");
  // 30 s de margen para que nadie libere la hora justo mientras se cobra.
  if (!e || (caducada(e, 30_000) && orden.status !== "COMPLETED"))
    throw new ErrorCita("caducada", "Se acabó el tiempo para pagar y no se hizo ningún cobro. Elige la hora otra vez.");
  const monto = orden.purchase_units[0].amount;
  if (monto?.currency_code !== "USD" || monto.value !== props(e).usd)
    throw new ErrorCita("importe", "El importe no coincide. No se hizo ningún cobro.", 400);

  const datos = {
    servicio: servicioDe(e),
    nombre: props(e).nombre,
    telefono: props(e).telefono,
  };
  const marcar = (estado: Estado, extra?: string) =>
    cal.cambiar(e.id, {
      ...presentar(datos, estado, extra),
      extendedProperties: {
        private: { ...props(e), estado, vence: String(Date.now() + MINUTOS_PARA_PAGAR * 60_000) },
      },
    });

  // Antes de cobrar se marca como "verificar": si algo falla a mitad, la cita no se pierde.
  await marcar("cobrando", `\nOrden: ${ordenId}`);
  let final: Orden;
  try {
    final = orden.status === "COMPLETED" ? orden : await capturarOrden(ordenId);
  } catch (x) {
    if (x instanceof ErrorPayPal && x.problema === "ORDER_ALREADY_CAPTURED") {
      final = await verOrden(ordenId);
    } else if (x instanceof ErrorPayPal && x.estado >= 400 && x.estado < 500) {
      await marcar("retenida");
      if (x.problema === "INSTRUMENT_DECLINED")
        throw new ErrorCita("rechazado", "PayPal rechazó ese método de pago. Prueba con otro.", 402);
      console.error(x);
      throw new ErrorCita("no-cobrado", "PayPal no pudo completar el pago y no se hizo ningún cobro.", 402);
    } else {
      console.error(x);
      throw new ErrorCita(
        "sin-confirmar",
        "No pudimos confirmar el pago. Tu hora está guardada: no pagues otra vez y escríbenos por WhatsApp.",
        502,
      );
    }
  }

  const cobro = final.purchase_units[0]?.payments?.captures?.[0];
  if (cobro?.status === "COMPLETED") {
    // Ya está cobrado: si Google falla aquí, el evento queda como "VERIFICAR PAGO".
    await marcar("pagada", ` US$${props(e).usd}\nTransacción: ${cobro.id}`).catch((x) => console.error(x));
    return resumen(e, "pagado");
  }
  if (cobro?.status === "DECLINED" || cobro?.status === "FAILED") {
    await marcar("retenida");
    throw new ErrorCita("rechazado", "PayPal rechazó ese método de pago. Prueba con otro.", 402);
  }
  return resumen(e, "revision");
}

/** El cliente cerró PayPal: libera la hora si todavía no se ha cobrado. */
export async function cancelarPago(ordenId: string) {
  exigirCalendario();
  const e = await citaDeOrden(await verOrden(ordenId));
  if (e && props(e).estado === "retenida") await calendario().borrar(e.id);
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

export async function leerOrden(req: Request) {
  const { orden } = ((await leerCuerpo(req)) ?? {}) as { orden?: unknown };
  if (typeof orden !== "string" || !/^[A-Z0-9]{8,36}$/.test(orden))
    throw new ErrorCita("datos", "Orden no válida.", 400);
  return orden;
}
