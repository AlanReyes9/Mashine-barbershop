import assert from "node:assert/strict";
import { test } from "node:test";
import { CLAVES_PAYPAL, CLIENTE, codigo, configurar, falso, PERMISO, REDIRECCION, SERVICIOS } from "./falso.ts";

const { ajustes, cambiarAjustes } = await import("../lib/ajustes.ts");
const { citaDirecta, disponibilidad, iniciarPago, pagoEnLinea } = await import("../lib/citas.ts");
const { accessToken, conectado, conectar, desconectar } = await import("../lib/conexion.ts");
const { fechasReservables } = await import("../lib/horario.ts");
const { guardarSeccion, subirFoto, verAjustes } = await import("../lib/panel.ts");
const { comprobarVuelta, empezarIda, entrar, exigirSesion } = await import("../lib/sesion.ts");

const guardar = (seccion: string, datos: unknown) => guardarSeccion({ seccion, datos }, REDIRECCION);
const ver = () => verAjustes(REDIRECCION);
const almacen = () => [...(globalThis as any).almacenLocal];
const fecha = fechasReservables(14)[3];
const cita = async () => ({ servicio: "corte", inicio: (await disponibilidad("corte", fecha))[0], nombre: "Ana", telefono: "8295550134" });

test("sin configurar no se puede reservar ni pagar", async () => {
  const a = await ajustes();
  assert.equal(conectado(a), false);
  assert.equal(pagoEnLinea(a), null);
  assert.deepEqual(a.servicios, []);
  await guardar("servicios", SERVICIOS);
  await assert.rejects(disponibilidad("corte", fecha), codigo("sin-calendario"));
  await assert.rejects(iniciarPago({}), codigo("sin-paypal"));
});

test("Google: conectar, cambiar de cuenta, perder el permiso y desconectar", async () => {
  await assert.rejects(guardar("google", { ...CLIENTE, clientId: "cualquier-cosa" }), codigo("datos"));
  falso.errorGoogle = "invalid_client";
  await assert.rejects(guardar("google", CLIENTE), codigo("datos"));
  falso.errorGoogle = "";
  await guardar("google", CLIENTE);
  falso.scope = "openid";
  await assert.rejects(conectar("c", REDIRECCION), codigo("permiso"));
  falso.scope = PERMISO;
  falso.apiActiva = false;
  await assert.rejects(conectar("c", REDIRECCION), codigo("api"));
  falso.apiActiva = true;

  await conectar("c", REDIRECCION);
  assert.equal((await ver()).google.correo, "barbero@example.com");
  assert.equal(await accessToken(), "t");
  await conectar("c", REDIRECCION);
  assert.deepEqual(falso.revocados, []);
  falso.correo = "otra@example.com";
  await conectar("c", REDIRECCION);
  assert.deepEqual(falso.revocados, ["refresh-barbero@example.com"]);

  // Guardar otra vez las mismas claves, sin escribir el secreto, no desconecta.
  await guardar("google", { clientId: CLIENTE.clientId, clientSecret: "" });
  assert.equal(conectado(await ajustes()), true);
  assert.equal((await ajustes()).google!.clientSecret, CLIENTE.clientSecret);

  falso.errorGoogle = "invalid_grant";
  (globalThis as any).accesoGoogle.vence = 0;
  await assert.rejects(accessToken(), codigo("sin-calendario"));
  assert.equal((await ver()).google.caducado, true);
  falso.errorGoogle = "";
  await desconectar();
  assert.equal(conectado(await ajustes()), false);
  assert.equal((await ver()).google.clientId, CLIENTE.clientId);
  // Otro ID de cliente exige su propio secreto.
  await assert.rejects(guardar("google", { clientId: "456-xyz.apps.googleusercontent.com", clientSecret: "" }), codigo("datos"));
});

test("PayPal: solo acepta claves que cobran de verdad", async () => {
  await configurar();
  await guardar("paypal", null);
  assert.equal(pagoEnLinea(await ajustes()), null);
  falso.paypal = "sandbox";
  await assert.rejects(guardar("paypal", CLAVES_PAYPAL), /Sandbox/);
  falso.paypal = "";
  await assert.rejects(guardar("paypal", CLAVES_PAYPAL), codigo("datos"));
  assert.equal((await ver()).paypal, null);
  falso.paypal = "live";
  await guardar("paypal", CLAVES_PAYPAL);
  assert.equal(pagoEnLinea(await ajustes()), CLAVES_PAYPAL.clientId);
  await guardar("paypal", { clientId: CLAVES_PAYPAL.clientId, clientSecret: "", activo: false });
  assert.equal(pagoEnLinea(await ajustes()), null);
  await assert.rejects(iniciarPago(await cita()), codigo("sin-paypal"));
});

test("los secretos no salen al panel ni se guardan sin cifrar", async () => {
  await configurar();
  for (const texto of [JSON.stringify(await ver()), String(almacen())])
    for (const s of [CLIENTE.clientSecret, CLAVES_PAYPAL.clientSecret, "refresh-"]) assert.ok(!texto.includes(s), s);
});

test("los servicios cambian en la web y las citas conservan los suyos", async () => {
  await configurar();
  await citaDirecta(await cita());
  const nuevos = [
    { id: "corte", nombre: " Corte  clásico ", minutos: 45, dop: 600, usd: 10.5 },
    { nombre: "Cejas", minutos: 15, dop: 200, usd: 4 },
  ];
  await guardar("servicios", nuevos);
  const { servicios } = await ajustes();
  assert.deepEqual(servicios.map((s) => [s.nombre, s.minutos, s.usd]), [["Corte clásico", 45, 10.5], ["Cejas", 15, 4]]);
  assert.match([...falso.eventos.values()][0].summary, /^Corte: Ana/);
  await assert.rejects(disponibilidad("corte-barba", fecha), codigo("servicio"));
  assert.ok((await disponibilidad(servicios[1].id, fecha)).length > 0);
  for (const malo of [{ ...nuevos[0], nombre: "" }, { ...nuevos[0], minutos: 0 }, { ...nuevos[0], dop: "5" }, { ...nuevos[0], usd: 0 }, null])
    await assert.rejects(guardar("servicios", [malo]), codigo("datos"));
});

test("horario, reglas, textos y contacto se validan", async () => {
  const { horario, reglas } = await ajustes();
  for (const malo of [null, horario.slice(1), [[600, 600], ...horario.slice(1)], [["a", 5], ...horario.slice(1)], [[0, 1500], ...horario.slice(1)]])
    await assert.rejects(guardar("horario", malo), codigo("datos"));
  // Un intervalo de 0 dejaría la web calculando horas sin fin.
  for (const malo of [{ intervalo: 0 }, { diasVisibles: 900 }, { avisos: ["x"] }, { avisos: [1, 2, 3, 4, 5, 6] }])
    await assert.rejects(guardar("reglas", { ...reglas, ...malo }), codigo("datos"));
  await guardar("reglas", { ...reglas, avisos: [10, 120, 10] });
  assert.deepEqual((await ajustes()).reglas.avisos, [120, 10]);
  await guardar("contacto", { telefono: "829-348-0152", instagram: "https://www.instagram.com/miguel_duran02/?hl=es", direccion: "" });
  assert.equal((await ajustes()).contacto.instagram, "miguel_duran02");
  await assert.rejects(guardar("contacto", { telefono: "123" }), codigo("datos"));
  await assert.rejects(guardar("textos", { lema: "" }), codigo("datos"));
  await assert.rejects(guardar("constructor", {}), codigo("datos"));
});

test("fotos: solo imágenes, con límite, y al quitarlas se borran", async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50)]);
  await assert.rejects(subirFoto(Buffer.from("<svg onload=alert(1)>")), codigo("datos"));
  while ((await ajustes()).fotos.length < 8) await subirFoto(jpg);
  await assert.rejects(subirFoto(jpg), codigo("datos"));
  const { fotos } = await ajustes();
  const antes = almacen().length;
  await guardar("fotos", [fotos[7], fotos[0], "../otra", fotos[0]]);
  assert.deepEqual((await ajustes()).fotos, [fotos[7], fotos[0]]);
  assert.equal(almacen().length, antes - 4);
});

test("dos cambios a la vez no se pisan", async () => {
  await Promise.all([
    cambiarAjustes((a) => ({ textos: { ...a.textos, lema: "uno" } })),
    cambiarAjustes((a) => ({ contacto: { ...a.contacto, direccion: "dos" } })),
  ]);
  const a = await ajustes(true);
  assert.deepEqual([a.textos.lema, a.contacto.direccion], ["uno", "dos"]);
});

const req = (cookie = "") => new Request("https://x/", { headers: { cookie } });
const galleta = (s: string) => s.split(";")[0];

test("la vuelta de Google solo vale si la empezó el barbero", async () => {
  await assert.rejects(empezarIda(req()), codigo("sesion"));
  const sesion = galleta(await entrar("una clave larga", "a"));
  const { state, cookie } = await empezarIda(req(sesion));
  await comprobarVuelta(req(galleta(cookie)), state);
  const valor = sesion.split("=")[1];
  for (const [c, s] of [["", state], ["mashine_google=", ""], ["mashine_google=a-9999999999999-b.c", "a-9999999999999-b.c"], [`mashine_google=${valor}`, valor]])
    await assert.rejects(comprobarVuelta(req(c), s), codigo("sesion"));
});

test("contraseña: sesión, cambio desde el panel y recuperación", async () => {
  await assert.rejects(entrar("otra", "a"), codigo("clave"));
  const vieja = galleta(await entrar("una clave larga", "a"));
  await exigirSesion(req(`x=1; ${vieja}`));
  await assert.rejects(exigirSesion(req()), codigo("sesion"));
  await assert.rejects(exigirSesion(req(vieja.replace("=1", "=2"))), codigo("sesion"));

  await assert.rejects(guardar("clave", { actual: "mal", nueva: "tijera roja 7" }), codigo("datos"));
  await assert.rejects(guardar("clave", { actual: "una clave larga", nueva: "12345678" }), codigo("datos"));
  await guardar("clave", { actual: "una clave larga", nueva: "tijera roja 7" });
  await assert.rejects(exigirSesion(req(vieja)), codigo("sesion"));
  await assert.rejects(entrar("una clave larga", "a"), codigo("clave"));
  await exigirSesion(req(galleta(await entrar("tijera roja 7", "a"))));

  // Cambiar ADMIN_PASSWORD en Vercel recupera el acceso.
  process.env.ADMIN_PASSWORD = "12345678";
  await entrar("12345678", "a");
  assert.equal((await ver()).claveFacil, true);
  await assert.rejects(entrar("tijera roja 7", "a"), codigo("clave"));
  process.env.ADMIN_PASSWORD = "";
  await assert.rejects(entrar("", "c"), codigo("sin-panel"));
  await assert.rejects(exigirSesion(req("mashine_admin=.")), codigo("sesion"));
  process.env.ADMIN_PASSWORD = "otra clave larga";
  for (let i = 0; i < 8; i++) await assert.rejects(entrar("mal", "b"), codigo("clave"));
  await assert.rejects(entrar("otra clave larga", "b"), codigo("espera"));
});
