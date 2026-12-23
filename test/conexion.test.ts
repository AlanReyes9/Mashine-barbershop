import assert from "node:assert/strict";
import { test } from "node:test";

process.env.DEMO = "1";
process.env.ADMIN_PASSWORD = "una clave larga";
process.env.GOOGLE_CLIENT_ID = "cliente";
process.env.GOOGLE_CLIENT_SECRET = "secreto";
delete process.env.BLOB_READ_WRITE_TOKEN;
const { accessToken, conectar, desconectar, estadoGoogle, modo } = await import("../lib/conexion.ts");
const { comprobarVuelta, empezarIda, entrar } = await import("../lib/sesion.ts");

const codigo = (c: string) => (e: any) => e.codigo === c;
const PERMISO = "openid https://www.googleapis.com/auth/calendar.events";
let correo = "a@example.com";
let scope = PERMISO;
let apiActiva = true;
let retirado = false;
let revocados: string[] = [];
globalThis.fetch = (async (url: string, init: any = {}) => {
  if (url.includes("/revoke")) return revocados.push(init.body.get("token")), new Response("");
  if (url.includes("/calendar/")) return apiActiva ? Response.json({}) : new Response("", { status: 403 });
  if (retirado) return Response.json({ error: "invalid_grant" }, { status: 400 });
  return Response.json({
    access_token: "acceso", expires_in: 3600, refresh_token: `refresh-${correo}`, scope,
    id_token: `x.${Buffer.from(JSON.stringify({ email: correo })).toString("base64url")}.x`,
  });
}) as typeof fetch;

test("conectar, cambiar de cuenta, perder el permiso y desconectar", async () => {
  assert.equal(await modo(), "demo");
  scope = "openid";
  await assert.rejects(conectar("c", "r"), codigo("permiso"));
  scope = PERMISO;
  apiActiva = false;
  await assert.rejects(conectar("c", "r"), codigo("api"));
  apiActiva = true;
  assert.equal(await modo(), "demo");

  await conectar("c", "r");
  assert.equal(await modo(), "google");
  assert.ok(!(globalThis as any).almacenLocal.includes("refresh"));
  assert.equal(await accessToken(), "acceso");
  await conectar("c", "r");
  assert.deepEqual(revocados, []);
  correo = "b@example.com";
  await conectar("c", "r");
  assert.deepEqual(revocados, ["refresh-a@example.com"]);
  assert.equal((await estadoGoogle("r")).correo, "b@example.com");

  await conectar("c", "r");
  retirado = true;
  await assert.rejects(accessToken(), codigo("sin-calendario"));
  assert.equal((await estadoGoogle("r")).caducado, true);
  retirado = false;

  // Tras desconectar no se vuelve al modo de prueba: se perderían citas de clientes.
  await desconectar();
  assert.equal(await modo(), "nada");
});

test("la vuelta de Google solo vale si la empezó el barbero", () => {
  const req = (cookie = "") => new Request("https://x/", { headers: { cookie } });
  assert.throws(() => empezarIda(req()), codigo("sesion"));
  const sesion = entrar("una clave larga", "a").split(";")[0];
  const { state, cookie } = empezarIda(req(sesion));
  const ida = cookie.split(";")[0];
  comprobarVuelta(req(ida), state);
  assert.throws(() => comprobarVuelta(req(), state), codigo("sesion"));
  assert.throws(() => comprobarVuelta(req("mashine_google="), ""), codigo("sesion"));
  assert.throws(() => comprobarVuelta(req("mashine_google=a-9999999999999-b.c"), "a-9999999999999-b.c"), codigo("sesion"));
  // La cookie de sesión no sirve como state.
  const valor = sesion.split("=")[1];
  assert.throws(() => comprobarVuelta(req(`mashine_google=${valor}`), valor), codigo("sesion"));
});
