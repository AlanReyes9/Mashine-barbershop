const base = () =>
  process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

/** Con precios de ejemplo solo se permite el modo de pruebas de PayPal. */
export const hayPayPal = (preciosDeEjemplo: boolean) =>
  !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET) &&
  (!preciosDeEjemplo || process.env.PAYPAL_ENV !== "live");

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

let token: { valor: string; vence: number } | undefined;

async function accessToken() {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const cred = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${base()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${cred}` },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new ErrorPayPal(r.status, undefined, "credenciales rechazadas");
  const d = await r.json();
  token = { valor: d.access_token, vence: Date.now() + d.expires_in * 1000 };
  return token.valor;
}

async function paypal(metodo: string, ruta: string, cuerpo?: object): Promise<Orden> {
  const r = await fetch(`${base()}/v2/checkout/orders${ruta}`, {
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
