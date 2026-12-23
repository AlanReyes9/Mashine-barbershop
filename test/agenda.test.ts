import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { codigo, configurar, falso, REDIRECCION } from "./falso.ts";

const { agenda, cambiarDia, diasCerrados } = await import("../lib/agenda.ts");
const { calendario } = await import("../lib/calendario.ts");
const { citaDirecta, disponibilidad } = await import("../lib/citas.ts");
const { diaSemana, fechaLocal, fechasReservables, instante, sumarDias } = await import("../lib/horario.ts");
const { INICIAL } = await import("../lib/negocio.ts");
const { guardarSeccion } = await import("../lib/panel.ts");

const [, , ayer2, fecha, otra] = fechasReservables(14);
const cita = (inicio: string) => ({ servicio: "corte", inicio, nombre: "Ana", telefono: "8295550134" });

before(configurar);
beforeEach(() => falso.eventos.clear());

test("un día cerrado no ofrece horas ni acepta citas, y se puede reabrir", async () => {
  const [hora] = await disponibilidad("corte", fecha);
  await cambiarDia({ fecha, cerrado: true });
  await cambiarDia({ fecha, cerrado: true });
  assert.equal(falso.eventos.size, 1);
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
  await calendario.crear({ summary: "Viaje", start: { date: otra }, end: { date: sumarDias(otra, 1) } });
  await calendario.crear({
    summary: "Médico",
    start: { dateTime: new Date(instante(ayer2, 18 * 60)).toISOString() },
    end: { dateTime: new Date(instante(ayer2, 19 * 60)).toISOString() },
  });
  const a = await agenda();
  assert.deepEqual(a.cerrados, { [fecha]: "panel", [otra]: "calendario" });
  assert.deepEqual(a.citas.map((c) => [c.nombre, c.estado, c.inicio]), [["Ana", "local", hora]]);
});

test("rechaza fechas pasadas, lejanas o inválidas", async () => {
  for (const f of [sumarDias(fechaLocal(Date.now()), -1), "2099-01-01", "2027-02-31", "x", null])
    await assert.rejects(cambiarDia({ fecha: f, cerrado: true }), codigo("datos"));
});

test("un día de la semana cerrado se cierra en la web y en la agenda", async () => {
  const horario = INICIAL.horario.map((t, d) => (d === diaSemana(fecha) ? null : t));
  await guardarSeccion({ seccion: "horario", datos: horario }, REDIRECCION);
  assert.ok((await diasCerrados()).includes(fecha));
  assert.equal((await agenda()).cerrados[fecha], "horario");
  assert.deepEqual(await disponibilidad("corte", fecha), []);
  await guardarSeccion({ seccion: "horario", datos: INICIAL.horario }, REDIRECCION);
});
