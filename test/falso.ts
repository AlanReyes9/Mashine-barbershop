// Google y PayPal de mentira, detrás de fetch. Importar antes que nada de lib/.
import assert from "node:assert/strict";

process.env.ADMIN_PASSWORD = "una clave larga";
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.BLOB_STORE_ID;

export const REDIRECCION = "https://x/api/admin/google/volver";
export const PERMISO = "openid https://www.googleapis.com/auth/calendar.events";
export const falso = {
  eventos: new Map<string, any>(),
  ordenes: new Map<string, any>(),
  captura: cobrar(),
  /** Lo que responde la fuente de la tasa de cambio. */
  cambio: { date: new Date().toISOString().slice(0, 10), usd: { dop: 60.94 } } as any,
  alCrear: undefined as (() => void) | undefined,
  correo: "barbero@example.com",
  scope: PERMISO,
  apiActiva: true,
  /** Error de OAuth que devuelve Google al pedir un token. */
  errorGoogle: "",
  revocados: [] as string[],
  /** Dónde sirven las claves de PayPal. */
  paypal: "live" as "live" | "sandbox" | "",
};
let n = 0;

export function cobrar(estado = "COMPLETED") {
  return (o: any) => {
    o.status = "COMPLETED";
    o.purchase_units[0].payments = { captures: [{ id: "CAP1", status: estado }] };
    return Response.json(o, { status: 201 });
  };
}
export const codigo = (c: string) => (e: any) => (assert.equal(e.codigo, c), true);

globalThis.fetch = (async (url: string, init: any = {}) => {
  const u = new URL(url);
  const m = init.method ?? "GET";
  if (u.pathname.endsWith("/currencies/usd.min.json"))
    return falso.cambio ? Response.json(falso.cambio) : new Response("", { status: 500 });
  if (u.host === "oauth2.googleapis.com") {
    if (u.pathname === "/revoke") return falso.revocados.push(init.body.get("token")), new Response("");
    const error = falso.errorGoogle || (init.body.get("code") === "comprobacion" ? "invalid_grant" : "");
    if (error) return Response.json({ error }, { status: 400 });
    return Response.json({
      access_token: "t", expires_in: 3600, refresh_token: `refresh-${falso.correo}`, scope: falso.scope,
      id_token: `x.${Buffer.from(JSON.stringify({ email: falso.correo })).toString("base64url")}.x`,
    });
  }
  if (u.pathname === "/v1/oauth2/token")
    return u.host === (falso.paypal === "live" ? "api-m.paypal.com" : falso.paypal && "api-m.sandbox.paypal.com")
      ? Response.json({ access_token: "p", expires_in: 3600 })
      : Response.json({}, { status: 401 });
  const cuerpo = init.body && JSON.parse(init.body);
  if (u.host === "www.googleapis.com") {
    if (!falso.apiActiva) return new Response("", { status: 403 });
    const { eventos } = falso;
    const id = u.pathname.split("/events")[1].slice(1);
    if (m === "POST") {
      const e = { ...cuerpo, id: `ev${++n}`, created: new Date().toISOString(), status: "confirmed" };
      eventos.set(e.id, e);
      falso.alCrear?.();
      return Response.json(e);
    }
    if (!id) {
      const [k, v] = u.searchParams.get("privateExtendedProperty")?.split("=") ?? [];
      const items = [...eventos.values()].filter(
        (e) =>
          Date.parse(e.start.dateTime ?? `${e.start.date}T04:00Z`) < Date.parse(u.searchParams.get("timeMax") ?? "2999-01-01") &&
          Date.parse(e.end.dateTime ?? `${e.end.date}T04:00Z`) > Date.parse(u.searchParams.get("timeMin") ?? "2000-01-01") &&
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
    falso.ordenes.set(o.id, o);
    return Response.json(o, { status: 201 });
  }
  return accion ? falso.captura(falso.ordenes.get(id)) : Response.json(falso.ordenes.get(id));
}) as typeof fetch;

export const SERVICIOS = [
  { id: "corte", nombre: "Corte", minutos: 30, dop: 500 },
  { id: "corte-barba", nombre: "Corte y barba", minutos: 60, dop: 800 },
];
export const CLIENTE = { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secreto-google" };
export const CLAVES_PAYPAL = { clientId: "AbCdEf_paypal-id", clientSecret: "secreto-de-paypal", activo: true };

/** Deja la web como la dejaría el barbero desde el panel. */
export async function configurar() {
  const { conectar } = await import("../lib/conexion.ts");
  const { guardarSeccion } = await import("../lib/panel.ts");
  const g = (seccion: string, datos: unknown) => guardarSeccion({ seccion, datos }, REDIRECCION);
  await g("servicios", SERVICIOS);
  await g("google", CLIENTE);
  await conectar("codigo", REDIRECCION);
  await g("paypal", CLAVES_PAYPAL);
}
