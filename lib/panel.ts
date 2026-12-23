import { randomUUID } from "node:crypto";
import { ajustes, cambiarAjustes, type Ajustes } from "./ajustes.ts";
import { borrarFoto, guardarFoto } from "./almacen.ts";
import { comprobarCliente, estadoGoogle, type EstadoGoogle } from "./conexion.ts";
import { ErrorCita } from "./errores.ts";
import { fechaLocal } from "./horario.ts";
import { MAX_FOTOS, type Web } from "./negocio.ts";
import { comprobarClaves } from "./paypal.ts";
import { cambiarClave, claveFacil } from "./sesion.ts";
import * as validar from "./validar.ts";

/** Lo que ve el panel. Los secretos nunca salen del servidor. */
export type AjustesPanel = Web & {
  google: EstadoGoogle;
  paypal: { clientId: string; activo: boolean } | null;
  claveFacil: boolean;
};

export async function verAjustes(redireccion: string, a?: Ajustes): Promise<AjustesPanel> {
  a ??= await ajustes(true);
  const { contacto, textos, horario, especiales, reglas, servicios, fotos, paypal } = a;
  return {
    contacto, textos, horario, especiales, reglas, servicios, fotos,
    google: await estadoGoogle(a, redireccion),
    paypal: paypal ? { clientId: paypal.clientId, activo: paypal.activo } : null,
    claveFacil: claveFacil(a),
  };
}

const mal = (texto: string) => new ErrorCita("datos", texto, 400);

const SECCIONES: Record<string, (datos: unknown, redireccion: string) => Promise<Ajustes>> = {
  contacto: async (d) => guardar({ contacto: validar.contacto(d) }),
  textos: async (d) => guardar({ textos: validar.textos(d) }),
  horario: async (d) => guardar({ horario: validar.horario(d) }),
  /** Una fecha cada vez, para no pisar otra que se guarde a la vez. */
  async especial(d) {
    const { fecha, turno } = validar.especial(d);
    const hoy = fechaLocal(Date.now());
    return cambiarAjustes((a) => {
      const quedan = Object.entries(a.especiales).filter(([f]) => f >= hoy && f !== fecha);
      return { especiales: Object.fromEntries(turno ? [...quedan, [fecha, turno]] : quedan) };
    });
  },
  reglas: async (d) => guardar({ reglas: validar.reglas(d) }),
  servicios: async (d) => guardar({ servicios: validar.servicios(d) }),
  clave: async (d) => cambiarClave(validar.objeto(d)),

  /** Nuevo orden, o quitar alguna. Añadir se hace subiendo la foto. */
  async fotos(d) {
    if (!Array.isArray(d)) throw mal("Lista de fotos no válida.");
    let quitadas: string[] = [];
    const a = await cambiarAjustes((a) => {
      const quedan = [...new Set(d)].filter((f) => a.fotos.includes(f));
      quitadas = a.fotos.filter((f) => !quedan.includes(f));
      return { fotos: quedan };
    });
    for (const f of quitadas) if (!f.includes(".")) await borrarFoto(f).catch((e) => console.error(e));
    return a;
  },

  async google(d, redireccion) {
    const previo = (await ajustes(true)).google;
    const nuevas = validar.claves(d, previo);
    if (!nuevas.clientId.endsWith(".apps.googleusercontent.com"))
      throw mal("El ID de cliente de Google termina en .apps.googleusercontent.com. Cópialo completo.");
    if (!(await comprobarCliente(nuevas, redireccion))) throw mal("Google no reconoce esas claves. Cópialas otra vez.");
    // El permiso de la cuenta pertenece a un ID de cliente: si cambia, hay que conectar de nuevo.
    return cambiarAjustes((a) => ({ google: a.google?.clientId === nuevas.clientId ? { ...a.google, ...nuevas } : nuevas }));
  },

  async paypal(d) {
    if (d === null) return cambiarAjustes(() => ({ paypal: undefined }));
    const activo = validar.objeto(d).activo !== false;
    const nuevas = validar.claves(d, (await ajustes(true)).paypal);
    const r = await comprobarClaves(nuevas);
    if (r === "pruebas") throw mal("Esas claves son de prueba (Sandbox) y no cobran de verdad. En PayPal cambia a Live y copia las de ahí.");
    if (r === "mal") throw mal("PayPal no reconoce esas claves. Cópialas otra vez desde la pestaña Live.");
    return cambiarAjustes(() => ({ paypal: { ...nuevas, activo } }));
  },
};
const guardar = (parte: Partial<Ajustes>) => cambiarAjustes(() => parte);

export async function guardarSeccion(cuerpo: unknown, redireccion: string) {
  const { seccion, datos } = validar.objeto(cuerpo);
  if (typeof seccion !== "string" || !Object.hasOwn(SECCIONES, seccion)) throw mal("Ajuste no válido.");
  return SECCIONES[seccion](datos, redireccion);
}

export function tipoDeFoto(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function subirFoto(datos: Buffer) {
  const tipo = tipoDeFoto(datos);
  if (!tipo || datos.length > 4_000_000) throw mal("Sube una foto JPG, PNG o WebP de menos de 4 MB.");
  const llena = () => mal(`Caben ${MAX_FOTOS} fotos. Quita una para subir otra.`);
  if ((await ajustes(true)).fotos.length >= MAX_FOTOS) throw llena();
  const id = randomUUID();
  await guardarFoto(id, datos, tipo);
  try {
    return await cambiarAjustes((a) => {
      if (a.fotos.length >= MAX_FOTOS) throw llena();
      return { fotos: [...a.fotos, id] };
    });
  } catch (e) {
    await borrarFoto(id).catch(() => {});
    throw e;
  }
}
