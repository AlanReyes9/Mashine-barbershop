import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { cobrar, codigo, configurar, falso } from "./falso.ts";

const { citaDirecta, confirmarPago, disponibilidad, iniciarPago } = await import("../lib/citas.ts");
const { agenda, eliminarCita } = await import("../lib/agenda.ts");
const { enDolares, pesosPorDolar } = await import("../lib/cambio.ts");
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
  assert.equal(estadoLocal(INICIAL, instante("2026-12-22", 17 * 60)).abierto, false);
  assert.equal(estadoLocal(INICIAL, instante("2026-12-22", 18 * 60)).abierto, true);
});

test("días de la semana cerrados y cierre a medianoche", () => {
  const h = horario.map((t, d) => (d === 1 || d === 2 ? null : d === 6 ? ([1080, 1440] as [number, number]) : t));
  const web = { ...INICIAL, horario: h };
  const domingo = instante("2026-12-20", 22 * 60);
  assert.equal(estadoLocal(web, domingo).texto, "Cerrado, abre el miércoles a las 6:00 p.\u00a0m.");
  assert.deepEqual(horasLibres(web, "2026-12-21", 30, [], domingo), []);
  assert.equal(horasLibres(web, "2026-12-26", 30, [], domingo).at(-1), "2026-12-27T03:30:00.000Z");
  assert.equal(estadoLocal(web, instante("2026-12-26", 1439)).abierto, true);
  assert.equal(estadoLocal({ horario: Array(7).fill(null), especiales: {} }).texto, "Cerrado");
  assert.deepEqual(resumenHorario(h).map((f) => f.nombre), ["Lunes y martes", "Miércoles y jueves", "Viernes", "Sábado", "Domingo"]);
});

test("el horario especial manda solo en su fecha", () => {
  // Martes y miércoles normalmente de 6 a 10 p. m.; lunes cerrado.
  const web = { ...INICIAL, horario: horario.map((t, d) => (d === 1 ? null : t)), especiales: { "2026-12-21": [540, 600], "2026-12-23": [600, 720] } as Record<string, [number, number]> };
  const domingo = instante("2026-12-20", 23 * 60);
  assert.deepEqual(horasLibres(web, "2026-12-21", 30, [], domingo).map((h) => h.slice(11, 16)), ["13:00", "13:30"]);
  assert.equal(horasLibres(web, "2026-12-22", 30, [], domingo)[0].slice(11, 16), "22:00");
  assert.equal(horasLibres(web, "2026-12-23", 30, [], domingo).length, 4);
  assert.deepEqual(horasLibres(web, "2026-12-28", 30, [], domingo), []);
  assert.equal(estadoLocal(web, domingo).texto, "Cerrado, abre mañana a las 9:00 a.\u00a0m.");
  assert.equal(estadoLocal(web, instante("2026-12-23", 660)).abierto, true);
  assert.equal(estadoLocal(web, instante("2026-12-23", 19 * 60)).abierto, false);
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

const hace = (min: number) => (unico().created = new Date(Date.now() - min * 60_000).toISOString());

test("tasa de cambio: sin un dato fiable no se cobra; si falla después, vale la última", async (t) => {
  const bueno = falso.cambio;
  t.mock.method(console, "error", () => {});
  for (const malo of [null, { ...bueno, date: "2020-01-01" }, { ...bueno, usd: { dop: 0.016 } }, {}]) {
    falso.cambio = malo;
    await assert.rejects(iniciarPago(await datos()), codigo("sin-tasa"));
  }
  assert.equal(ordenes.size, 0);
  falso.cambio = bueno;
  assert.equal(await pesosPorDolar(), 60.94);
  falso.cambio = null;
  assert.equal(await pesosPorDolar(), 60.94);
  falso.cambio = bueno;
  assert.equal(enDolares(6094, 60.94).total, "105.70");
  for (let dop = 100; dop < 3000; dop += 7) {
    const d = enDolares(dop, 60.94490644);
    const suma = [d.precio, d.comision, d.fija].reduce((t, v) => t + Math.round(Number(v) * 100), 0);
    assert.equal(suma, Math.round(Number(d.total) * 100)); // PayPal rechaza una suma que no cuadre.
  }
  assert.deepEqual(enDolares(600, 60.94490644), { precio: "9.85", comision: "0.54", fija: "0.30", total: "10.69" });
});

test("PayPal: no agenda nada hasta cobrar, usa el precio del servidor y marca PAGADO", async () => {
  const d = await datos({ usd: 0.01 });
  const p = await iniciarPago(d);
  assert.equal(eventos.size, 0);
  assert.ok((await disponibilidad("corte", fecha)).includes(d.inicio));
  const [u] = ordenes.get(p.orden).purchase_units;
  assert.equal(u.amount.value, "8.96");
  assert.equal(u.amount.breakdown.item_total.value, "8.96");
  assert.deepEqual(u.items.map((i: any) => [i.name, i.unit_amount.value]), [
    ["Corte", "8.21"], ["Comisión de PayPal 5.40%", "0.45"], ["Cargo fijo USD $0.30", "0.30"],
  ]);
  assert.equal((await confirmarPago(p)).pago, "pagado");
  assert.match(unico().summary, /PAGADO/);
  assert.match(unico().description, /Precio: RD\$500\nPago: PAGADO US\$8\.96\nServicio: US\$8\.21\nComisión de PayPal 5\.40%: US\$0\.45\nCargo fijo USD \$0\.30\n/);
  assert.ok(!(await disponibilidad("corte", fecha)).includes(d.inicio));
  falso.captura = () => assert.fail("no debe cobrar dos veces");
  assert.equal((await confirmarPago(p)).pago, "pagado");
  assert.equal(eventos.size, 1);
});

test("PayPal: si la hora se ocupa mientras paga, no cobra", async () => {
  const d = await datos();
  const p = await iniciarPago(d);
  await citaDirecta({ ...d, telefono: "829-555-0199" });
  falso.captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago(p), codigo("ocupada"));
  assert.equal(eventos.size, 1);
});

test("PayPal: no cobra fuera de plazo ni con datos o importe cambiados", async (t) => {
  const p = await iniciarPago(await datos());
  const otro = await iniciarPago(await datos());
  falso.captura = () => assert.fail("no debe cobrar");
  await assert.rejects(confirmarPago({ ...p, orden: otro.orden }), codigo("datos"));
  await assert.rejects(confirmarPago({ orden: p.orden }), codigo("datos"));
  const [texto, sello] = p.reserva.split(".");
  const r = JSON.parse(Buffer.from(texto, "base64url").toString());
  const falsa = Buffer.from(JSON.stringify({ ...r, desglose: { ...r.desglose, total: "0.01" } })).toString("base64url");
  await assert.rejects(confirmarPago({ ...p, reserva: `${falsa}.${sello}` }), codigo("datos"));
  ordenes.get(p.orden).purchase_units[0].amount.value = "0.01";
  await assert.rejects(confirmarPago(p), codigo("importe"));
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * 60_000 });
  await assert.rejects(confirmarPago(otro), codigo("caducada"));
  assert.equal(eventos.size, 0);
});

test("PayPal: un pago rechazado no deja cita y se puede reintentar", async () => {
  const p = await iniciarPago(await datos());
  falso.captura = () => Response.json({ details: [{ issue: "INSTRUMENT_DECLINED" }] }, { status: 422 });
  await assert.rejects(confirmarPago(p), codigo("rechazado"));
  assert.equal(eventos.size, 0);
  falso.captura = cobrar("DECLINED");
  const q = await iniciarPago(await datos());
  await assert.rejects(confirmarPago(q), codigo("rechazado"));
  assert.equal(eventos.size, 0);
  falso.captura = cobrar();
  assert.equal((await confirmarPago(p)).pago, "pagado");
});

test("PayPal: si cobra pero se corta la respuesta, la cita queda pagada", async () => {
  const p = await iniciarPago(await datos());
  falso.captura = (o: any) => (cobrar()(o), new Response("caído", { status: 503 }));
  assert.equal((await confirmarPago(p)).pago, "pagado");
  assert.match(unico().summary, /PAGADO/);
});

test("PayPal: el panel aclara los cobros en duda", async () => {
  // Nunca se cobró: se borra cuando ya nadie puede pagarla.
  const p = await iniciarPago(await datos());
  falso.captura = () => new Response("caído", { status: 503 });
  await assert.rejects(confirmarPago(p), codigo("sin-confirmar"));
  assert.deepEqual((await agenda()).citas, []);
  hace(10);
  assert.equal((await agenda()).citas[0].estado, "cobrando");
  hace(40);
  assert.deepEqual((await agenda()).citas, []);
  assert.equal(eventos.size, 0);
  // En revisión: se queda, y pasa a pagada cuando PayPal la acepta.
  falso.captura = cobrar("PENDING");
  const q = await iniciarPago(await datos());
  assert.equal((await confirmarPago(q)).pago, "revision");
  hace(40);
  assert.equal((await agenda()).citas[0].estado, "cobrando");
  ordenes.get(q.orden).purchase_units[0].payments.captures[0].status = "COMPLETED";
  assert.equal((await agenda()).citas[0].estado, "pagada");
});

test("la agenda limpia las reservas sin pagar de la versión anterior", async () => {
  await citaDirecta(await datos());
  Object.assign(unico().extendedProperties.private, { estado: "retenida", vence: "1" });
  assert.deepEqual((await agenda()).citas, []);
  assert.equal(eventos.size, 0);
});

test("eliminar una cita libera la hora, pero no toca otros eventos ni un cobro en curso", async () => {
  const d = await datos();
  await citaDirecta(d);
  const { id } = unico();
  await eliminarCita({ id });
  await eliminarCita({ id });
  assert.ok((await disponibilidad("corte", fecha)).includes(d.inicio));
  eventos.set("propio", { id: "propio", start: { dateTime: d.inicio }, end: { dateTime: d.inicio } });
  await assert.rejects(eliminarCita({ id: "propio" }), codigo("datos"));
  await assert.rejects(eliminarCita({}), codigo("datos"));
  eventos.clear();
  falso.captura = cobrar("PENDING");
  await confirmarPago(await iniciarPago(d));
  await assert.rejects(eliminarCita({ id: unico().id }), codigo("cobrando"));
  assert.equal(eventos.size, 1);
});
