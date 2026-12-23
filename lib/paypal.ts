import { ajustes } from "./ajustes.ts";

const API = "https://api-m.paypal.com";

export type Orden = {
  id: string;
  status: string;
  purchase_units: {
    custom_id?: string;
    amount?: { currency_code: string; value: string };
    payments?: { captures?: { id: string; status: string }[] };
  }[];
};

export class ErrorPayPal extends Error {
  estado: number;
  problema?: string;
  constructor(estado: number, problema: string | undefined, texto: string) {
    super(`PayPal ${estado}: ${texto}`);
    this.estado = estado;
    this.problema = problema;
  }
}

type Claves = { clientId: string; clientSecret: string };
const pedirToken = (c: Claves, base = API) =>
  fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}` },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(10_000),
  });

/** Pregunta a PayPal si las claves sirven para cobrar de verdad. */
export async function comprobarClaves(c: Claves): Promise<"bien" | "pruebas" | "mal"> {
  const r = await pedirToken(c);
  if (r.ok) return "bien";
  if (r.status !== 401 && r.status !== 400) throw new ErrorPayPal(r.status, undefined, "no se pudieron comprobar las claves");
  const s = await pedirToken(c, "https://api-m.sandbox.paypal.com").catch(() => null);
  return s?.ok ? "pruebas" : "mal";
}

let token: { de: string; valor: string; vence: number } | undefined;

async function accessToken() {
  // Aunque el pago en línea se apague, los pagos ya empezados deben terminar.
  const c = (await ajustes()).paypal;
  if (!c) throw new ErrorPayPal(503, undefined, "sin claves");
  const de = `${c.clientId}:${c.clientSecret}`;
  if (token?.de === de && token.vence > Date.now() + 60_000) return token.valor;
  const r = await pedirToken(c);
  // 503: que falle la autorización nunca significa que el cobro fue rechazado.
  if (!r.ok) throw new ErrorPayPal(503, undefined, `credenciales rechazadas (${r.status})`);
  const d = await r.json();
  token = { de, valor: d.access_token, vence: Date.now() + d.expires_in * 1000 };
  return token.valor;
}

async function paypal(metodo: string, ruta: string, cuerpo?: object): Promise<Orden> {
  const r = await fetch(`${API}/v2/checkout/orders${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: cuerpo && JSON.stringify(cuerpo),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const texto = await r.text();
  if (!r.ok) {
    let problema: string | undefined;
    try {
      problema = JSON.parse(texto).details?.[0]?.issue;
    } catch {}
    throw new ErrorPayPal(r.status, problema, texto);
  }
  return JSON.parse(texto);
}

export const crearOrden = (eventoId: string, descripcion: string, usd: string) =>
  paypal("POST", "", {
    intent: "CAPTURE",
    purchase_units: [
      { custom_id: eventoId, description: descripcion, amount: { currency_code: "USD", value: usd } },
    ],
    // No se fija payment_source: la misma orden sirve para PayPal y para tarjeta.
    application_context: { shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" },
  });
export const verOrden = (id: string) => paypal("GET", `/${encodeURIComponent(id)}`);
export const capturarOrden = (id: string) => paypal("POST", `/${encodeURIComponent(id)}/capture`, {});
