import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

process.env.DEMO = "1";
const { agenda, cambiarDia, diasCerrados } = await import("../lib/agenda.ts");
const { calendario } = await import("../lib/calendario.ts");
const { citaDirecta, disponibilidad } = await import("../lib/citas.ts");
const { fechaLocal, fechasReservables, instante, sumarDias } = await import("../lib/horario.ts");
const { catalogo, guardarServicios } = await import("../lib/servicios.ts");
const { entrar, exigirSesion } = await import("../lib/sesion.ts");

const [, , ayer2, fecha, otra] = fechasReservables();
const cita = (inicio: string) => ({ servicio: "corte", inicio, nombre: "Ana", telefono: "8295550134", pago: "local" });
const codigo = (c: string) => (e: any) => e.codigo === c;

beforeEach(() => (globalThis as any).citasDemo.clear());

test("un día cerrado no ofrece horas ni acepta citas, y se puede reabrir", async () => {
  const [hora] = await disponibilidad("corte", fecha);
  await cambiarDia({ fecha, cerrado: true });
  await cambiarDia({ fecha, cerrado: true });
  assert.equal((globalThis as any).citasDemo.size, 1);
  assert.deepEqual(await diasCerrados(), [fecha]);
  assert.deepEqual(await disponibilidad("corte", fecha), []);
  await assert.rejects(citaDirecta(cita(hora)), codigo("ocupada"));
  for (const vecino of [ayer2, otra]) assert.ok((await disponibilidad("corte", vecino)).length > 0);
  await cambiarDia({ fecha, cerrado: false });
  assert.deepEqual(await diasCerrados(), []);
  assert.equal((await citaDirecta(cita(hora))).inicio, hora);
});

test("la agenda muestra las citas y los bloqueos propios del calendario", async () => {
  const [hora] = await disponibilidad("corte", fecha);
  await citaDirecta(cita(hora));
  await cambiarDia({ fecha, cerrado: true });
  await calendario().crear({ summary: "Viaje", start: { date: otra }, end: { date: sumarDias(otra, 1) } });
  await calendario().crear({
    summary: "Médico",
    start: { dateTime: new Date(instante(ayer2, 18 * 60)).toISOString() },
    end: { dateTime: new Date(instante(ayer2, 19 * 60)).toISOString() },
  });
  const a = await agenda();
  assert.deepEqual(a.cerrados, { [fecha]: "panel", [otra]: "calendario" });
  assert.deepEqual(a.citas.map((c) => [c.nombre, c.estado, c.inicio]), [["Ana", "local", hora]]);
});

test("los servicios del panel sustituyen a los de ejemplo y las citas conservan los suyos", async () => {
  assert.equal((await catalogo()).ejemplo, true);
  const [hora] = await disponibilidad("corte", fecha);
  await citaDirecta(cita(hora));
  const nuevos = [
    { id: "corte", nombre: " Corte  clásico ", minutos: 45, dop: 600, usd: 10.5 },
    { nombre: "Cejas", minutos: 15, dop: 200, usd: 4 },
  ];
  await guardarServicios({ servicios: nuevos });
  await guardarServicios({ servicios: nuevos });
  const c = await catalogo();
  assert.equal(c.ejemplo, false);
  assert.deepEqual(c.servicios.map((s) => [s.nombre, s.minutos, s.usd]), [["Corte clásico", 45, 10.5], ["Cejas", 15, 4]]);
  assert.equal((globalThis as any).citasDemo.size, 2);
  assert.equal((await agenda()).citas[0].servicio, "Corte");
  await assert.rejects(disponibilidad("barba", fecha), codigo("servicio"));
  assert.ok((await disponibilidad(c.servicios[1].id, fecha)).length > 0);
  for (const malo of [[], [{ ...nuevos[0], nombre: "" }], [{ ...nuevos[0], minutos: 0 }], [{ ...nuevos[0], dop: "5" }], [{ ...nuevos[0], usd: 0 }]])
    await assert.rejects(guardarServicios({ servicios: malo }), codigo("datos"));
});

test("rechaza fechas pasadas, lejanas o inválidas", async () => {
  for (const f of [sumarDias(fechaLocal(Date.now()), -1), "2099-01-01", "2027-02-31", "x", null])
    await assert.rejects(cambiarDia({ fecha: f, cerrado: true }), codigo("datos"));
});

test("la sesión exige la contraseña y no se puede falsificar", () => {
  const req = (cookie = "") => new Request("https://x/", { headers: { cookie } });
  delete process.env.ADMIN_PASSWORD;
  assert.throws(() => entrar("", "a"), codigo("sin-panel"));
  assert.throws(() => exigirSesion(req("mashine_admin=.")), codigo("sesion"));
  process.env.ADMIN_PASSWORD = "una clave larga";
  assert.throws(() => entrar("otra", "a"), codigo("clave"));
  const galleta = entrar("una clave larga", "a").split(";")[0];
  exigirSesion(req(`x=1; ${galleta}`));
  assert.throws(() => exigirSesion(req()), codigo("sesion"));
  assert.throws(() => exigirSesion(req(galleta.replace("=1", "=2"))), codigo("sesion"));
  process.env.ADMIN_PASSWORD = "otra clave larga";
  assert.throws(() => exigirSesion(req(galleta)), codigo("sesion"));
  for (let i = 0; i < 8; i++) assert.throws(() => entrar("mal", "b"), codigo("clave"));
  assert.throws(() => entrar("otra clave larga", "b"), codigo("espera"));
});
