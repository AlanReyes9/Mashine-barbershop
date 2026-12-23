import { ErrorCita } from "./errores.ts";
import { COMISION, type Desglose } from "./negocio.ts";

// Pesos por dólar, al día. PayPal no procesa pesos dominicanos: el precio se
// convierte al pagar. Misma fuente en dos servidores: github.com/fawazahmed0/exchange-api
const FUENTES = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
  "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json",
];
const VIGENCIA = 6 * 3_600_000;
let ultimo: { pesos: number; leido: number } | undefined;

export async function pesosPorDolar(): Promise<number> {
  if (ultimo && Date.now() - ultimo.leido < VIGENCIA) return ultimo.pesos;
  for (const url of FUENTES) {
    try {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5_000) });
      if (!r.ok) throw new Error(`${r.status}`);
      const d = await r.json();
      const pesos = d.usd?.dop;
      // Un dato viejo o absurdo cobraría mal: mejor no cobrar en línea.
      if (typeof pesos !== "number" || pesos < 30 || pesos > 150 || !(Date.now() - Date.parse(d.date) < 7 * 86_400_000))
        throw new Error(`dato no válido: ${d.date} ${pesos}`);
      ultimo = { pesos, leido: Date.now() };
      return pesos;
    } catch (x) {
      console.error(`Tasa de cambio, ${url}:`, x);
    }
  }
  throw new ErrorCita("sin-tasa", "Ahora mismo no se puede pagar en línea. Inténtalo en unos minutos o elige pagar en el local.", 503);
}

// Hacia arriba al centavo, sin que un error de coma flotante sume uno de más.
const alCentavo = (usd: number) => Math.ceil(usd * 100 - 1e-6) / 100;

/** Importe para PayPal: el precio en dólares, la comisión y el cargo fijo. */
export function enDolares(dop: number, pesos: number): Desglose {
  const precio = alCentavo(dop / pesos);
  const comision = alCentavo((precio * COMISION.porciento) / 100);
  const { fija } = COMISION;
  const [p, c, f, t] = [precio, comision, fija, precio + comision + fija].map((n) => n.toFixed(2));
  return { precio: p, comision: c, fija: f, total: t };
}
