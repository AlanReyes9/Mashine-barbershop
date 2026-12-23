import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";

Object.assign(process.env, {
  GOOGLE_CLIENT_ID: "cliente",
  GOOGLE_CLIENT_SECRET: "secreto",
  PAYPAL_CLIENT_ID: "id",
  PAYPAL_CLIENT_SECRET: "secreto",
});

delete process.env.DEMO;
delete process.env.BLOB_READ_WRITE_TOKEN;
const { conectar } = await import("../lib/conexion.ts");
const { cancelarPago, citaDirecta, confirmarPago, disponibilidad, iniciarPago } = await import("../lib/citas.ts");
const { diaSemana, fechasReservables, horasLibres, instante, estadoLocal } = await import("../lib/horario.ts");

// Google y PayPal de mentira, detrás de fetch.
let eventos: Map<string, any>;
let ordenes: Map<string, any>;
let captura: (o: any) => Response;
let alCrear: (() => void) | undefined;
let n = 0;

const cobrar = (estado = "COMPLETED") => (o: any) => {
  o.status = "COMPLETED";
  o.purchase_units[0].payments = { captures: [{ id: "CAP1", status: estado }] };
  return Response.json(o, { status: 201 });
};

globalThis.fetch = (async (url: string, init: any = {}) => {
  const u = new URL(url);
  const m = init.method ?? "GET";
  if (u.searchParams.get("maxResults") === "1") return Response.json({ items: [] });
  if (u.pathname.endsWith("/token")) return Response.json({
    access_token: "t", expires_in: 3600, refresh_token: "r",
    scope: "openid https://www.googleapis.com/auth/calendar.events",
    id_token: `x.${Buffer.from('{"email":"barbero@example.com"}').toString("base64url")}.x`,
  });
  const cuerpo = init.body && JSON.parse(init.body);
  if (u.host === "www.googleapis.com") {
    const id = u.pathname.split("/events")[1].slice(1);
    if (m === "POST") {
      const e = { ...cuerpo, id: `ev${++n}`, created: new Date().toISOString(), status: "confirmed" };
      eventos.set(e.id, e);
      alCrear?.();
      return Response.json(e);
    }
    if (!id) {
      const [k, v] = u.searchParams.get("privateExtendedProperty")?.split("=") ?? [];
      const items = [...eventos.values()].filter(
        (e) =>
          Date.parse(e.start.dateTime ?? `${e.start.date}T04:00Z`) < Date.parse(u.searchParams.get("timeMax")!) &&
          Date.parse(e.end.dateTime ?? `${e.end.date}T04:00Z`) > Date.parse(u.searchParams.get("timeMin")!) &&
          (!k || e.extendedProperties?.private?.[k] === v),
      );
      return Response.json({ items });
    }
    if (!eventos.has(id)) return new Response("", { status: 404 });
    if (m === "DELETE") return eventos.delete(id), new Response(null, { status: 204 });
    if (m === "PATCH") eventos.set(id, { ...eventos.get(id), ...cuerpo });
    return Response.json(eventos.get(id));
  }
  const [, id, accion] = u.pathname.split("/orders")[1].split("/");
  if (!id) {
    const o = { ...cuerpo, id: `ORDEN000${++n}`, status: "CREATED" };
    ordenes.set(o.id, o);
    return Response.json(o, { status: 201 });
  }
  return accion ? captura(ordenes.get(id)) : Response.json(ordenes.get(id));
}) as typeof fetch;

before(() => conectar("codigo", "https://x/volver"));

beforeEach(() => {
  eventos = new Map();
  ordenes = new Map();
  captura = cobrar();
  alCrear = undefined;
});

const fecha = fechasReservables()[3];
const cierto = async (servicio = "corte") => (await disponibilidad(servicio, fecha))[1];
const datos = async (mas = {}) => ({ servicio: "corte", inicio: await cierto(), nombre: "Ana", telefono: "829-555-0134", ...mas });
const unico = () => [...eventos.values()][0];
const codigo = (c: string) => (e: any) => e.codigo === c;

test("el horario coincide con el de la puerta", () => {
  const ahora = instante("2026-12-20", 1); // domingo, 12:01 a. m.
  const esperado: Record<number, [string, string]> = {
    0: ["14:00", "01:30"], 1: ["14:00", "00:30"], 2: ["22:00", "01:30"], 3: ["22:00", "01:30"],
    4: ["22:00", "01:30"], 5: ["14:00", "00:30"], 6: ["14:00", "01:30"],
  };
  for (const f of fechasReservables(ahora)) {
    const h = horasLibres(f, 30, [], ahora);
    assert.deepEqual([h[0].slice(11, 16), h.at(-1)!.slice(11, 16)], esperado[diaSemana(f)], f);
  }
  assert.equal(estadoLocal(instante("2026-12-22", 17 * 60)).abierto, false);
  assert.equal(estadoLocal(instante("2026-12-22", 18 * 60)).abierto, true);
});

test("no ofrece horas pasadas ni fechas fuera de rango", () => {
  const ahora = instante("2026-12-20", 15 * 60);
  assert.equal(horasLibres("2026-12-20", 30, [], ahora)[0], new Date(instante("2026-12-20", 15 * 60 + 30)).toISOString());
  assert.deepEqual(horasLibres("2026-12-19", 30, [], ahora), []);
  assert.deepEqual(horasLibres("2027-01-30", 30, [], ahora), []);
});

test("reservar en el local crea el evento y ocupa la hora", async () => {
  const d = await datos();
  assert.equal((await citaDirecta(d)).pago, "local");
  assert.deepEqual(unico().reminders.overrides.map((a: any) => a.minutes), [60, 10]);
  assert.match(unico().summary, /Corte: Ana \(Paga en el local\)/);
  assert.ok(!(await disponibilidad("corte", fecha)).includes(d.inicio));
  // Un servicio de 60 min tampoco puede empezar media hora antes.
  const antes = new Date(Date.parse(d.inicio) - 1_800_000).toISOString();
  assert.ok(!(await disponibilidad("corte-barba", fecha)).includes(antes));
  await assert.rejects(citaDirecta(d), codigo("ocupada"));
});

test("un evento de día completo bloquea el día; uno marcado como libre, no", async () => {
  const manana = new Date(Date.parse(fecha) + 86_400_000).toISOString().slice(0, 10);
  const e: any = { id: "v", summary: "Vacaciones", start: { date: fecha }, end: { date: manana } };
  eventos.set("v", e);
  assert.deepEqual(await disponibilidad("corte", fecha), []);
  e.transparency = "transparent";
  assert.ok((await disponibilidad("corte", fecha)).length > 0);
});

test("si dos reservan a la vez, gana la primera", async () => {
  const d = await datos();
  alCrear = () => {
    alCrear = undefined;
    eventos.set("otra", { ...unico(), id: "otra", created: "2020-01-01T00:00:00Z" });
  };
  await assert.rejects(citaDirecta(d), codigo("ocupada"));
  assert.deepEqual([...eventos.keys()], ["otra"]);
});

test("rechaza datos inválidos y demasiadas citas por teléfono", async () => {
  await assert.rejects(citaDirecta(await datos({ telefono: "123" })), codigo("datos"));
  await assert.rejects(citaDirecta(await datos({ inicio: "2020-01-01T14:00:00Z" })), codigo("ocupada"));
  for (let i = 0; i < 3; i++) await citaDirecta(await datos());
  await assert.rejects(citaDirecta(await datos()), codigo("limite"));
});

test("PayPal: guarda la hora, cobra el precio del servidor y marca PAGADO", async () => {
  const d = await datos({ usd: 0.01 });
  const id = await iniciarPago(d);
  assert.deepEqual(ordenes.get(id).purchase_units[0].amount, { currency_code: "USD", value: "9.00" });
  assert.ok(!(await disponibilidad("corte", fecha)).includes(d.inicio));
  assert.equal((await confirmarPago(id)).pago, "pagado");
  assert.match(unico().summary, /PAGADO/);
  captura = () => assert.fail("no debe cobrar dos veces");
  assert.equal((await confirmarPago(id)).pago, "pagado");
  await cancelarPago(id);
  assert.equal(eventos.size, 1);
});

test("PayPal: no cobra si caducó y la hora queda libre", async () => {
  const id = await iniciarPago(await datos());
  unico().extendedProperties.private.vence = "1";
  captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago(id), codigo("caducada"));
  await disponibilidad("corte", fecha);
  assert.equal(eventos.size, 0);
});

test("PayPal: rechaza una orden ajena que apunta a la misma cita", async () => {
  await iniciarPago(await datos());
  ordenes.set("FALSA0001", { id: "FALSA0001", status: "APPROVED", purchase_units: [{ custom_id: unico().id, amount: { currency_code: "USD", value: "0.01" } }] });
  captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago("FALSA0001"), codigo("caducada"));
});

test("PayPal: tarjeta rechazada conserva la hora para reintentar", async () => {
  const id = await iniciarPago(await datos());
  captura = () => Response.json({ details: [{ issue: "INSTRUMENT_DECLINED" }] }, { status: 422 });
  await assert.rejects(confirmarPago(id), codigo("rechazado"));
  assert.equal(unico().extendedProperties.private.estado, "retenida");
  captura = cobrar();
  assert.equal((await confirmarPago(id)).pago, "pagado");
});

test("PayPal: cobro dudoso o pendiente nunca pierde la cita", async () => {
  const id = await iniciarPago(await datos());
  captura = () => new Response("caído", { status: 503 });
  await assert.rejects(confirmarPago(id), codigo("sin-confirmar"));
  unico().extendedProperties.private.vence = "1";
  await disponibilidad("corte", fecha);
  assert.match(unico().summary, /VERIFICAR PAGO/);
  captura = cobrar("PENDING");
  assert.equal((await confirmarPago(id)).pago, "revision");
});

test("PayPal: cancelar libera la hora", async () => {
  const id = await iniciarPago(await datos());
  await cancelarPago(id);
  assert.equal(eventos.size, 0);
});
