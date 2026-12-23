import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { cobrar, codigo, configurar, falso } from "./falso.ts";

const { cancelarPago, citaDirecta, confirmarPago, disponibilidad, iniciarPago } = await import("../lib/citas.ts");
const { diaSemana, estadoLocal, fechasReservables, horasLibres, instante, resumenHorario } = await import("../lib/horario.ts");
const { INICIAL } = await import("../lib/negocio.ts");

before(configurar);
beforeEach(() => {
  falso.eventos.clear();
  falso.ordenes.clear();
  falso.captura = cobrar();
  falso.alCrear = undefined;
});

const { eventos, ordenes } = falso;
const { horario } = INICIAL;
const fecha = fechasReservables(14)[3];
const cierto = async (servicio = "corte") => (await disponibilidad(servicio, fecha))[1];
const datos = async (mas = {}) => ({ servicio: "corte", inicio: await cierto(), nombre: "Ana", telefono: "829-555-0134", ...mas });
const unico = () => [...eventos.values()][0];

test("el horario coincide con el de la puerta", () => {
  const ahora = instante("2026-12-20", 1); // domingo, 12:01 a. m.
  const esperado: Record<number, [string, string]> = {
    0: ["14:00", "01:30"], 1: ["14:00", "00:30"], 2: ["22:00", "01:30"], 3: ["22:00", "01:30"],
    4: ["22:00", "01:30"], 5: ["14:00", "00:30"], 6: ["14:00", "01:30"],
  };
  for (const f of fechasReservables(14, ahora)) {
    const h = horasLibres(INICIAL, f, 30, [], ahora);
    assert.deepEqual([h[0].slice(11, 16), h.at(-1)!.slice(11, 16)], esperado[diaSemana(f)], f);
  }
  assert.equal(estadoLocal(horario, instante("2026-12-22", 17 * 60)).abierto, false);
  assert.equal(estadoLocal(horario, instante("2026-12-22", 18 * 60)).abierto, true);
});

test("días de la semana cerrados y cierre a medianoche", () => {
  const h = horario.map((t, d) => (d === 1 || d === 2 ? null : d === 6 ? ([1080, 1440] as [number, number]) : t));
  const web = { ...INICIAL, horario: h };
  const domingo = instante("2026-12-20", 22 * 60);
  assert.equal(estadoLocal(h, domingo).texto, "Cerrado, abre el miércoles a las 6:00 p.\u00a0m.");
  assert.deepEqual(horasLibres(web, "2026-12-21", 30, [], domingo), []);
  assert.equal(horasLibres(web, "2026-12-26", 30, [], domingo).at(-1), "2026-12-27T03:30:00.000Z");
  assert.equal(estadoLocal(h, instante("2026-12-26", 1439)).abierto, true);
  assert.equal(estadoLocal([null, null, null, null, null, null, null]).texto, "Cerrado");
  assert.deepEqual(resumenHorario(h).map((f) => f.nombre), ["Lunes y martes", "Miércoles y jueves", "Viernes", "Sábado", "Domingo"]);
});

test("no ofrece horas pasadas ni fechas fuera de rango", () => {
  const ahora = instante("2026-12-20", 15 * 60);
  assert.equal(horasLibres(INICIAL, "2026-12-20", 30, [], ahora)[0], new Date(instante("2026-12-20", 15 * 60 + 30)).toISOString());
  assert.deepEqual(horasLibres(INICIAL, "2026-12-19", 30, [], ahora), []);
  assert.deepEqual(horasLibres(INICIAL, "2027-01-30", 30, [], ahora), []);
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
  falso.alCrear = () => {
    falso.alCrear = undefined;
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
  falso.captura = () => assert.fail("no debe cobrar dos veces");
  assert.equal((await confirmarPago(id)).pago, "pagado");
  await cancelarPago(id);
  assert.equal(eventos.size, 1);
});

test("PayPal: no cobra si caducó y la hora queda libre", async () => {
  const id = await iniciarPago(await datos());
  unico().extendedProperties.private.vence = "1";
  falso.captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago(id), codigo("caducada"));
  await disponibilidad("corte", fecha);
  assert.equal(eventos.size, 0);
});

test("PayPal: rechaza una orden ajena que apunta a la misma cita", async () => {
  await iniciarPago(await datos());
  ordenes.set("FALSA0001", { id: "FALSA0001", status: "APPROVED", purchase_units: [{ custom_id: unico().id, amount: { currency_code: "USD", value: "0.01" } }] });
  falso.captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago("FALSA0001"), codigo("caducada"));
});

test("PayPal: tarjeta rechazada conserva la hora para reintentar", async () => {
  const id = await iniciarPago(await datos());
  falso.captura = () => Response.json({ details: [{ issue: "INSTRUMENT_DECLINED" }] }, { status: 422 });
  await assert.rejects(confirmarPago(id), codigo("rechazado"));
  assert.equal(unico().extendedProperties.private.estado, "retenida");
  falso.captura = cobrar();
  assert.equal((await confirmarPago(id)).pago, "pagado");
});

test("PayPal: cobro dudoso o pendiente nunca pierde la cita", async () => {
  const id = await iniciarPago(await datos());
  falso.captura = () => new Response("caído", { status: 503 });
  await assert.rejects(confirmarPago(id), codigo("sin-confirmar"));
  unico().extendedProperties.private.vence = "1";
  await disponibilidad("corte", fecha);
  assert.match(unico().summary, /VERIFICAR PAGO/);
  falso.captura = cobrar("PENDING");
  assert.equal((await confirmarPago(id)).pago, "revision");
});

test("PayPal: cancelar libera la hora", async () => {
  const id = await iniciarPago(await datos());
  await cancelarPago(id);
  assert.equal(eventos.size, 0);
});
