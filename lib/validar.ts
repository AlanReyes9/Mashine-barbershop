import { randomUUID } from "node:crypto";
import { ErrorCita } from "./errores.ts";
import { fechaLocal, sumarDias } from "./horario.ts";
import { MAX_SERVICIOS, MESES_PANEL, type Contacto, type Horario, type Reglas, type Servicio, type Textos, type Turno } from "./negocio.ts";

const mal = (texto: string) => new ErrorCita("datos", texto, 400);
type Obj = Record<string, unknown>;
export const objeto = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});

function texto(x: unknown, nombre: string, max: number, min = 0) {
  const t = String(x ?? "").replace(/\s+/g, " ").trim();
  if (t.length < min) throw mal(`Escribe ${nombre}.`);
  if (t.length > max) throw mal(`Acorta ${nombre}: caben ${max} caracteres.`);
  return t;
}
function entero(x: unknown, nombre: string, min: number, max: number) {
  if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > max) throw mal(`${nombre} debe estar entre ${min} y ${max}.`);
  return x;
}

export function contacto(x: unknown): Contacto {
  const o = objeto(x);
  const telefono = texto(o.telefono, "tu teléfono", 25);
  const n = telefono.replace(/\D/g, "").length;
  if (n < 10 || n > 15) throw mal("Escribe el teléfono completo, por ejemplo 829-555-0134.");
  // Se acepta @usuario o el enlace del perfil.
  const instagram = texto(o.instagram, "tu Instagram", 100).replace(/^.*instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  if (!/^[\w.]{0,30}$/.test(instagram)) throw mal("Escribe tu usuario de Instagram, por ejemplo @miguel_duran02.");
  return { telefono, instagram, direccion: texto(o.direccion, "la dirección", 160) };
}

export function textos(x: unknown): Textos {
  const o = objeto(x);
  return {
    lema: texto(o.lema, "la frase de la portada", 160, 1),
    versiculo: texto(o.versiculo, "el versículo", 400),
    cita: texto(o.cita, "la cita del versículo", 60),
  };
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export function horario(x: unknown): Horario {
  if (!Array.isArray(x) || x.length !== 7) throw mal("Falta algún día del horario.");
  return x.map((d, i) => (d === null ? null : turno(d, `El ${DIAS[i]}`)));
}
function turno(x: unknown, dia: string): Turno {
  const [abre, cierra] = Array.isArray(x) ? x : [];
  if (![abre, cierra].every((m) => Number.isInteger(m) && m >= 0 && m <= 1440)) throw mal(`${dia} tiene horas no válidas. Revísalas.`);
  if (abre >= cierra) throw mal(`${dia} debe cerrar después de abrir.`);
  return [abre, cierra];
}

/** Fechas del panel: de hoy a seis meses. */
export function fechaPanel(x: unknown): string {
  const hoy = fechaLocal(Date.now());
  if (
    typeof x !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(x) ||
    Number.isNaN(Date.parse(x)) ||
    new Date(x).toISOString().slice(0, 10) !== x ||
    x < hoy ||
    x > sumarDias(hoy, MESES_PANEL * 30)
  )
    throw mal("Esa fecha no se puede cambiar.");
  return x;
}

/** turno null: esa fecha vuelve al horario de la semana. */
export function especial(x: unknown): { fecha: string; turno: Turno | null } {
  const o = objeto(x);
  return { fecha: fechaPanel(o.fecha), turno: o.turno === null ? null : turno(o.turno, "Ese día") };
}

export function reglas(x: unknown): Reglas {
  const o = objeto(x);
  const avisos = Array.isArray(o.avisos) ? o.avisos : [];
  // Google admite 5 avisos por evento.
  if (avisos.length > 5) throw mal("Puedes tener hasta 5 avisos.");
  const intervalo = entero(o.intervalo, "El tiempo entre horas", 5, 240);
  return {
    intervalo,
    antelacion: entero(o.antelacion, "La antelación", 0, 2880),
    diasVisibles: entero(o.diasVisibles, "Los días que se pueden reservar", 1, 60),
    maxCitas: entero(o.maxCitas, "Las citas por teléfono", 1, 20),
    avisos: [...new Set(avisos.map((a) => entero(a, "Cada aviso", 0, 10080)))].sort((a, b) => b - a),
  };
}

export function servicios(x: unknown): Servicio[] {
  if (!Array.isArray(x)) throw mal("Lista de servicios no válida.");
  if (x.length > MAX_SERVICIOS) throw mal(`Puedes tener hasta ${MAX_SERVICIOS} servicios.`);
  const ids = new Set<string>();
  return x.map((y, i) => {
    const s = objeto(y);
    const nombre = texto(s.nombre, `el nombre del servicio ${i + 1}`, 40, 2);
    const { minutos, dop } = s;
    if (typeof minutos !== "number" || !Number.isInteger(minutos) || minutos < 5 || minutos > 240)
      throw mal(`La duración de "${nombre}" debe estar entre 5 y 240 minutos.`);
    if (typeof dop !== "number" || !Number.isInteger(dop) || dop < 1 || dop > 100_000)
      throw mal(`Escribe el precio en pesos de "${nombre}", sin decimales.`);
    let id = String(s.id ?? "");
    if (!/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) id = randomUUID();
    ids.add(id);
    return { id, nombre, minutos, dop };
  });
}

/** Un secreto vacío conserva el guardado, siempre que sea del mismo ID de cliente. */
export function claves(x: unknown, previas?: { clientId: string; clientSecret: string }) {
  const o = objeto(x);
  const clientId = String(o.clientId ?? "").trim();
  if (!/^[\w.-]{10,200}$/.test(clientId)) throw mal("Revisa el ID de cliente: cópialo completo.");
  let clientSecret = String(o.clientSecret ?? "").trim();
  if (!clientSecret && previas?.clientId === clientId) clientSecret = previas.clientSecret;
  if (!/^[\w.-]{10,200}$/.test(clientSecret)) throw mal("Pega el secreto de cliente completo.");
  return { clientId, clientSecret };
}
