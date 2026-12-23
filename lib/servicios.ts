import { randomUUID } from "node:crypto";
import { calendario, props } from "./calendario.ts";
import { ErrorCita, exigirCalendario } from "./citas.ts";
import { SERVICIOS_EJEMPLO, type Servicio } from "./negocio.ts";

// La lista vive en un evento de configuración del mismo calendario, con fecha
// del año 2000 para que no estorbe. Cada servicio es una propiedad privada.
const FECHA = "2000-01-01";
const DESDE = Date.parse("1999-12-30T00:00:00Z");
const HASTA = Date.parse("2000-01-04T00:00:00Z");
const MAX = 20;

export type Catalogo = {
  servicios: Servicio[];
  /** true mientras el barbero no haya guardado los suyos. */
  ejemplo: boolean;
};

const buscar = async () => (await calendario().listar(DESDE, HASTA, "tipo=servicios"))[0];

export async function catalogo(): Promise<Catalogo> {
  exigirCalendario();
  const e = await buscar();
  if (!e) return { servicios: SERVICIOS_EJEMPLO, ejemplo: true };
  const p = props(e);
  return { servicios: Array.from({ length: Number(p.total) }, (_, i) => JSON.parse(p[`s${i}`])), ejemplo: false };
}

export function validarServicios(cuerpo: unknown): Servicio[] {
  const lista = (cuerpo as { servicios?: unknown } | null)?.servicios;
  const mal = (texto: string) => new ErrorCita("datos", texto, 400);
  if (!Array.isArray(lista) || !lista.length) throw mal("Deja al menos un servicio.");
  if (lista.length > MAX) throw mal(`Puedes tener hasta ${MAX} servicios.`);
  const ids = new Set<string>();
  return lista.map((x, i) => {
    const s = (x ?? {}) as Record<string, unknown>;
    const nombre = String(s.nombre ?? "").replace(/\s+/g, " ").trim();
    if (nombre.length < 2 || nombre.length > 40) throw mal(`Escribe un nombre de 2 a 40 letras en el servicio ${i + 1}.`);
    const { minutos, dop, usd } = s;
    if (typeof minutos !== "number" || !Number.isInteger(minutos) || minutos < 5 || minutos > 240)
      throw mal(`La duración de "${nombre}" debe estar entre 5 y 240 minutos.`);
    if (typeof dop !== "number" || !Number.isInteger(dop) || dop < 1 || dop > 100_000)
      throw mal(`Escribe el precio en pesos de "${nombre}", sin decimales.`);
    if (typeof usd !== "number" || !(usd >= 1 && usd <= 2_000)) throw mal(`El precio en dólares de "${nombre}" debe ser de 1 o más.`);
    let id = String(s.id ?? "");
    if (!/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) id = randomUUID();
    ids.add(id);
    return { id, nombre, minutos, dop, usd: Math.round(usd * 100) / 100 };
  });
}

export async function guardarServicios(cuerpo: unknown): Promise<Catalogo> {
  exigirCalendario();
  const servicios = validarServicios(cuerpo);
  const evento = {
    summary: "Servicios de la web (no borrar)",
    description: `Se editan desde el panel /admin de la web.\n\n${servicios
      .map((s) => `${s.nombre}: ${s.minutos} min, RD$${s.dop}, US$${s.usd.toFixed(2)}`)
      .join("\n")}`,
    transparency: "transparent",
    start: { date: FECHA },
    end: { date: "2000-01-02" },
    extendedProperties: {
      private: {
        tipo: "servicios",
        total: String(servicios.length),
        ...Object.fromEntries(servicios.map((s, i) => [`s${i}`, JSON.stringify(s)])),
      },
    },
  };
  const e = await buscar();
  if (e) await calendario().cambiar(e.id, evento);
  else await calendario().crear(evento);
  return { servicios, ejemplo: false };
}
