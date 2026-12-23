"use client";

import { useEffect, useState } from "react";
import type { Agenda } from "../../lib/agenda.ts";
import { fechaLocal, horasDe, instante, sumarDias, textoDia, turnoDe } from "../../lib/horario.ts";
import { MAX_FOTOS, MAX_SERVICIOS, LINEA_COMISION, LINEA_FIJA, MESES_PANEL, urlFoto, type Horario, type Servicio, type Turno } from "../../lib/negocio.ts";
import type { AjustesPanel } from "../../lib/panel.ts";
import { api, type ErrorAPI } from "../api.ts";

type Props = { ajustes: AjustesPanel; alGuardar: (a: AjustesPanel) => void; alCaducar: (e: unknown) => void };

const EN_LA_WEB = "Guardado. Se verá en la web en menos de un minuto.";

/** Guarda una sección y lleva la cuenta del aviso, el error y el botón. */
function useGuardar({ alGuardar, alCaducar }: Props) {
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  async function hacer(f: () => Promise<AjustesPanel>, mensaje = EN_LA_WEB) {
    setAviso("");
    setError("");
    setGuardando(true);
    try {
      const a = await f();
      alGuardar(a);
      setAviso(mensaje);
      return a;
    } catch (e) {
      if ((e as ErrorAPI).codigo === "sesion") alCaducar(e);
      else setError((e as Error).message);
      return null;
    } finally {
      setGuardando(false);
    }
  }
  const guardar = (seccion: string, datos: unknown, mensaje?: string) =>
    hacer(() => api<AjustesPanel>("/api/admin/ajustes", { seccion, datos }), mensaje);
  const limpiar = () => {
    setAviso("");
    setError("");
  };
  const estado = (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <p role="status" className="estado">{aviso}</p>
    </>
  );
  return { hacer, guardar, limpiar, guardando, estado, setError };
}

function Guardar({ g, texto = "Guardar" }: { g: { guardando: boolean }; texto?: string }) {
  return <button className="boton" disabled={g.guardando}>{g.guardando ? "Guardando…" : texto}</button>;
}

/* Servicios */
type Fila = { clave: string; id?: string; nombre: string; minutos: string; dop: string };
const aFilas = (l: Servicio[]): Fila[] =>
  l.map((s) => ({ clave: s.id, id: s.id, nombre: s.nombre, minutos: `${s.minutos}`, dop: `${s.dop}` }));
const nueva = (): Fila => ({ clave: `nuevo-${Math.random()}`, nombre: "", minutos: "30", dop: "" });

export function Servicios(p: Props) {
  const g = useGuardar(p);
  const [filas, setFilas] = useState(() => aFilas(p.ajustes.servicios));
  const [cambio, setCambio] = useState(0);
  useEffect(() => {
    api<{ pesos: number }>("/api/cambio").then((d) => setCambio(d.pesos), () => {});
  }, []);
  const editar = (f: Fila[]) => {
    setFilas(f);
    g.limpiar();
  };
  return (
    <form
      className="hoja servicios-panel"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const a = await g.guardar(
          "servicios",
          filas.map((f) => ({ id: f.id, nombre: f.nombre, minutos: Number(f.minutos), dop: Number(f.dop) })),
        );
        if (a) setFilas(aFilas(a.servicios));
      }}
    >
      <p>
        Escribe los precios en pesos. PayPal no los acepta, así que al pagar en línea se convierten a dólares al cambio del
        día{cambio ? ` (hoy, RD$${cambio.toFixed(2)} por dólar)` : ""} y el total incluye «{LINEA_COMISION}» y «{LINEA_FIJA}». Las citas ya reservadas conservan su precio.
      </p>
      {filas.length === 0 && <p>Todavía no hay servicios. Añade el primero para que tus clientes puedan reservar.</p>}
      <ul>
        {filas.map((f, i) => {
          const campo = (k: "nombre" | "minutos" | "dop", etiqueta: string, extra: object) => (
            <label className={k}>
              {etiqueta}
              <input required value={f[k]} onChange={(e) => editar(filas.map((x) => (x === f ? { ...x, [k]: e.target.value } : x)))} {...extra} />
            </label>
          );
          return (
            <li key={f.clave} role="group" aria-label={f.nombre || `Servicio ${i + 1}`}>
              {campo("nombre", "Servicio", { minLength: 2, maxLength: 40 })}
              {campo("minutos", "Minutos", { type: "number", inputMode: "numeric", min: 5, max: 240, step: 5 })}
              {campo("dop", "Precio RD$", { type: "number", inputMode: "numeric", min: 1, max: 100000, step: 1 })}
              <button type="button" className="enlace" onClick={() => editar(filas.filter((x) => x !== f))} aria-label={`Quitar ${f.nombre || `servicio ${i + 1}`}`}>
                Quitar
              </button>
            </li>
          );
        })}
      </ul>
      {g.estado}
      <div className="acciones">
        <button type="button" className="boton secundario" disabled={filas.length >= MAX_SERVICIOS} onClick={() => editar([...filas, nueva()])}>
          Añadir servicio
        </button>
        <Guardar g={g} texto="Guardar servicios" />
      </div>
    </form>
  );
}

/* Horario */
const SEMANA = [[1, "Lunes"], [2, "Martes"], [3, "Miércoles"], [4, "Jueves"], [5, "Viernes"], [6, "Sábado"], [0, "Domingo"]] as const;
const aHora = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const aMinutos = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function AbreCierra({ t, poner }: { t: Turno; poner: (t: Turno) => void }) {
  return (
    <>
      <label>Abre <input type="time" required value={aHora(t[0])} onChange={(e) => e.target.value && poner([aMinutos(e.target.value), t[1]])} /></label>
      {/* Medianoche como cierre es el final del día, no el principio. */}
      <label>Cierra <input type="time" required value={aHora(t[1])} onChange={(e) => e.target.value && poner([t[0], aMinutos(e.target.value) || 1440])} /></label>
    </>
  );
}

const nombreDia = (f: string) => textoDia(new Date(instante(f)).toISOString());

export function Especiales(p: Props & { agenda: Agenda | null }) {
  const g = useGuardar(p);
  const [fecha, setFecha] = useState("");
  const [turno, setTurno] = useState<Turno>([600, 1260]);
  const hoy = fechaLocal(Date.now());
  const puestos = Object.entries(p.ajustes.especiales).filter(([f]) => f >= hoy).sort(([a], [b]) => a.localeCompare(b));

  function avisoDe() {
    const base = `El ${nombreDia(fecha)} abres de ${horasDe(turno)}`;
    const cierre = p.agenda?.cerrados[fecha];
    if (cierre === "panel") return `${base} Pero ese día está cerrado en tu Agenda: ábrelo allí para que se pueda reservar.`;
    if (cierre === "calendario") return `${base} Pero un evento tuyo de Google Calendar lo mantiene cerrado: bórralo allí para que se pueda reservar.`;
    const fuera = p.agenda?.citas.filter((c) => {
      const m = (Date.parse(c.inicio) - instante(fecha)) / 60_000;
      return m >= 0 && m < 1440 && (m < turno[0] || m >= turno[1]);
    }).length;
    if (fuera) return `${base} Tienes ${fuera === 1 ? "1 cita" : `${fuera} citas`} fuera de esas horas. No se cancelan solas: avisa a tus clientes.`;
    return base;
  }

  return (
    <form
      className="hoja"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (await g.guardar("especial", { fecha, turno }, avisoDe())) setFecha("");
      }}
    >
      <h2>Horario especial</h2>
      <p>Cambia las horas de un solo día, aunque normalmente cierres. Los demás siguen igual. Para no trabajar ese día, ciérralo en la Agenda.</p>
      <label>
        Día
        <input
          type="date"
          required
          min={hoy}
          max={sumarDias(hoy, MESES_PANEL * 30)}
          value={fecha}
          onChange={(e) => {
            const f = e.target.value;
            setFecha(f);
            if (f) setTurno(turnoDe(p.ajustes, f) ?? [600, 1260]);
            g.limpiar();
          }}
        />
      </label>
      {fecha && <div className="especial-horas"><AbreCierra t={turno} poner={(t) => { setTurno(t); g.limpiar(); }} /></div>}
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Guardar este día" /></div>
      {puestos.length > 0 && (
        <>
          <h3>Días con horario especial</h3>
          <ul className="libres">
            {puestos.map(([f, t]) => (
              <li key={f}>
                <div>{nombreDia(f)}<span>{horasDe(t)}</span></div>
                <button
                  type="button"
                  className="enlace"
                  disabled={g.guardando}
                  aria-label={`Quitar el horario especial del ${nombreDia(f)}`}
                  onClick={() => g.guardar("especial", { fecha: f, turno: null }, `El ${nombreDia(f)} vuelve a su horario de siempre.`)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </form>
  );
}

export function Horas(p: Props) {
  const g = useGuardar(p);
  const [dias, setDias] = useState<Horario>(p.ajustes.horario);
  const poner = (d: number, v: Horario[number]) => {
    setDias(dias.map((x, i) => (i === d ? v : x)));
    g.limpiar();
  };
  return (
    <form className="hoja" onSubmit={(ev) => { ev.preventDefault(); g.guardar("horario", dias); }}>
      <h2>Horas de la semana</h2>
      <p>Es el horario de siempre. Las citas ya reservadas no cambian.</p>
      <ul className="semana">
        {SEMANA.map(([d, nombre]) => {
          const t = dias[d];
          return (
            <li key={d} role="group" aria-label={nombre}>
              <label className="interruptor">
                <input type="checkbox" checked={!!t} onChange={(e) => poner(d, e.target.checked ? (p.ajustes.horario[d] ?? [600, 1260]) : null)} />
                <span>{nombre}</span>
              </label>
              {t ? <div><AbreCierra t={t} poner={(v) => poner(d, v)} /></div> : <p>Cerrado</p>}
            </li>
          );
        })}
      </ul>
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Guardar horario" /></div>
    </form>
  );
}

const tiempo = (m: number) =>
  m === 0 ? "sin mínimo" : m % 1440 === 0 ? (m === 1440 ? "1 día" : `${m / 1440} días`) : m % 60 === 0 ? (m === 60 ? "1 hora" : `${m / 60} horas`) : `${m} minutos`;
const con = (lista: number[], v: number[]) => [...new Set([...lista, ...v])].sort((a, b) => a - b);

export function ReglasReserva(p: Props) {
  const g = useGuardar(p);
  const [r, setR] = useState(p.ajustes.reglas);
  const cambiar = (x: Partial<typeof r>) => {
    setR({ ...r, ...x });
    g.limpiar();
  };
  const elegir = (k: "intervalo" | "antelacion" | "diasVisibles" | "maxCitas", etiqueta: string, lista: number[], ver: (n: number) => string) => (
    <label>
      {etiqueta}
      <select value={r[k]} onChange={(e) => cambiar({ [k]: Number(e.target.value) })}>
        {con(lista, [p.ajustes.reglas[k]]).map((n) => <option key={n} value={n}>{ver(n)}</option>)}
      </select>
    </label>
  );
  return (
    <form className="hoja" onSubmit={(ev) => { ev.preventDefault(); g.guardar("reglas", r); }}>
      <h2>Reglas de reserva</h2>
      <div className="campos">
        {elegir("intervalo", "Una hora de inicio cada", [15, 20, 30, 45, 60], tiempo)}
        {elegir("antelacion", "Reservar con antelación mínima de", [0, 30, 60, 120, 240, 1440], tiempo)}
        {elegir("diasVisibles", "Se puede reservar hasta", [7, 14, 21, 30, 60], (n) => `${n} días antes`)}
        {elegir("maxCitas", "Citas pendientes por teléfono", [1, 2, 3, 5, 10], String)}
      </div>
      <fieldset>
        <legend>Avisos en tu teléfono antes de cada cita</legend>
        <div className="casillas">
          {con([10, 30, 60, 120, 1440], p.ajustes.reglas.avisos).map((n) => (
            <label key={n}>
              <input type="checkbox" checked={r.avisos.includes(n)} onChange={(e) => cambiar({ avisos: e.target.checked ? [...r.avisos, n] : r.avisos.filter((x) => x !== n) })} />
              {tiempo(n)}
            </label>
          ))}
        </div>
      </fieldset>
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Guardar reglas" /></div>
    </form>
  );
}

/* Mi web */
async function encoger(archivo: File): Promise<Blob> {
  const img = await createImageBitmap(archivo).catch(() => {
    throw new Error(`No se pudo abrir ${archivo.name}. Usa una foto JPG o PNG.`);
  });
  const escala = Math.min(1, 1920 / Math.max(img.width, img.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo preparar la foto."))), "image/jpeg", 0.84));
}

export function Fotos(p: Props) {
  const g = useGuardar(p);
  const { fotos } = p.ajustes;
  const mover = (i: number, n: number) => {
    const l = [...fotos];
    [l[i], l[i + n]] = [l[i + n], l[i]];
    g.guardar("fotos", l);
  };
  return (
    <section className="hoja">
      <h2>Fotos de la portada</h2>
      <p>Pasan solas al entrar en la web. Sube fotos de tu local y de tus cortes: mejor horizontales y sin texto.</p>
      <ul className="galeria">
        {fotos.map((f, i) => (
          <li key={f}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urlFoto(f)} alt={`Foto ${i + 1}`} loading="lazy" />
            <div>
              <button type="button" disabled={g.guardando || i === 0} onClick={() => mover(i, -1)} aria-label={`Mover foto ${i + 1} antes`}>‹</button>
              <button type="button" className="enlace" disabled={g.guardando} onClick={() => g.guardar("fotos", fotos.filter((x) => x !== f))} aria-label={`Quitar foto ${i + 1}`}>Quitar</button>
              <button type="button" disabled={g.guardando || i === fotos.length - 1} onClick={() => mover(i, 1)} aria-label={`Mover foto ${i + 1} después`}>›</button>
            </div>
          </li>
        ))}
      </ul>
      {g.estado}
      <div className="acciones">
        <label className={g.guardando || fotos.length >= MAX_FOTOS ? "boton apagado" : "boton"}>
          {g.guardando ? "Guardando…" : fotos.length >= MAX_FOTOS ? `Ya tienes ${MAX_FOTOS} fotos` : "Subir fotos"}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={g.guardando || fotos.length >= MAX_FOTOS}
            onChange={async (e) => {
              const archivos = [...(e.target.files ?? [])];
              e.target.value = "";
              for (const a of archivos) if (!(await g.hacer(async () => api<AjustesPanel>("/api/admin/fotos", await encoger(a))))) break;
            }}
          />
        </label>
      </div>
    </section>
  );
}

export function TextosWeb(p: Props) {
  const g = useGuardar(p);
  const [t, setT] = useState(p.ajustes.textos);
  const cambiar = (x: Partial<typeof t>) => {
    setT({ ...t, ...x });
    g.limpiar();
  };
  return (
    <form className="hoja" onSubmit={(ev) => { ev.preventDefault(); g.guardar("textos", t); }}>
      <h2>Textos</h2>
      <label>Frase de la portada<textarea rows={2} required maxLength={160} value={t.lema} onChange={(e) => cambiar({ lema: e.target.value })} /></label>
      <label>Versículo del final<textarea rows={4} maxLength={400} value={t.versiculo} onChange={(e) => cambiar({ versiculo: e.target.value })} /></label>
      <label>Cita<input maxLength={60} value={t.cita} onChange={(e) => cambiar({ cita: e.target.value })} /></label>
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Guardar textos" /></div>
    </form>
  );
}

export function Contacto(p: Props) {
  const g = useGuardar(p);
  const [c, setC] = useState(p.ajustes.contacto);
  const cambiar = (x: Partial<typeof c>) => {
    setC({ ...c, ...x });
    g.limpiar();
  };
  return (
    <form
      className="hoja"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const a = await g.guardar("contacto", c);
        if (a) setC(a.contacto);
      }}
    >
      <h2>Contacto</h2>
      <div className="campos">
        <label>WhatsApp<input type="tel" required maxLength={25} value={c.telefono} onChange={(e) => cambiar({ telefono: e.target.value })} /></label>
        <label>Instagram<input maxLength={100} autoCapitalize="none" value={c.instagram} onChange={(e) => cambiar({ instagram: e.target.value })} /></label>
      </div>
      <label>Dirección<input maxLength={160} value={c.direccion} onChange={(e) => cambiar({ direccion: e.target.value })} /></label>
      <p className="nota">Con la dirección puesta, la web enlaza a Google Maps.</p>
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Guardar contacto" /></div>
    </form>
  );
}

/* Google Calendar */
const VUELTA: Record<string, string> = {
  cancelado: "No diste el permiso, así que no se conectó ninguna cuenta.",
  permiso: "Faltó marcar el permiso del calendario. Conecta otra vez y deja marcada esa casilla.",
  api: "Google rechazó el acceso al calendario. Activa Google Calendar API en tu proyecto de Google Cloud y conecta otra vez.",
  sesion: "La conexión tardó demasiado. Inténtalo otra vez.",
  fallo: "Google no completó la conexión. Inténtalo otra vez.",
};

function Copiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <span className="copiar">
      <code>{texto}</code>
      <button type="button" className="enlace" onClick={() => navigator.clipboard.writeText(texto).then(() => setCopiado(true), () => {})}>
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </span>
  );
}

export function Google(p: Props & { alCambiar: () => Promise<void> }) {
  const g = useGuardar(p);
  const e = p.ajustes.google;
  const [vuelta, setVuelta] = useState("");
  const [id, setId] = useState(e.clientId ?? "");
  const [secreto, setSecreto] = useState("");
  const [saliendo, setSaliendo] = useState(false);
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("google");
    if (!v) return;
    setVuelta(v);
    history.replaceState(null, "", "/admin#google");
  }, []);
  const conectada = e.correo && !e.caducado;

  async function desconectar() {
    if (!confirm("La web dejará de aceptar reservas hasta que conectes una cuenta. Las citas que ya están en tu calendario se quedan ahí. ¿Desconectar?")) return;
    setSaliendo(true);
    setVuelta("");
    try {
      await api("/api/admin/google", {});
      await p.alCambiar();
    } catch (x) {
      if ((x as ErrorAPI).codigo === "sesion") p.alCaducar(x);
      else g.setError((x as Error).message);
    } finally {
      setSaliendo(false);
    }
  }

  return (
    <>
      {e.clientId && (
        <section className="hoja">
          <h2>Tu cuenta</h2>
          {conectada ? (
            <p>Las citas se guardan en el calendario de <strong>{e.correo}</strong>. Lo que tengas marcado como «Ocupado» también bloquea esas horas.</p>
          ) : e.caducado ? (
            <p>Google ya no acepta el permiso de {e.correo} y la web no puede tomar reservas. Conecta la cuenta otra vez.</p>
          ) : (
            <p>Inicia sesión con la cuenta donde quieres recibir las citas y acepta el permiso del calendario. Google avisará de que no ha verificado la app: es la tuya, entra en «Configuración avanzada» y continúa.</p>
          )}
          {vuelta === "ok" && conectada && <p className="estado" role="status">Cuenta conectada. Ya puedes recibir reservas.</p>}
          {VUELTA[vuelta] && <p className="error" role="alert">{VUELTA[vuelta]}</p>}
          <div className="acciones">
            <a className={conectada ? "boton secundario" : "boton"} href="/api/admin/google/conectar">
              {conectada ? "Cambiar de cuenta" : "Conectar con Google"}
            </a>
            {e.correo && <button type="button" className="enlace" disabled={saliendo} onClick={desconectar}>Desconectar</button>}
          </div>
        </section>
      )}
      <form
        className="hoja"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (conectada && id.trim() !== e.clientId && !confirm("Con otro ID de cliente tendrás que conectar tu cuenta otra vez. ¿Seguir?")) return;
          if (await g.guardar("google", { clientId: id, clientSecret: secreto }, "Claves guardadas. Ahora conecta tu cuenta.")) setSecreto("");
        }}
      >
        <h2>Claves de Google</h2>
        <details open={!e.clientId}>
          <summary>Cómo conseguirlas</summary>
          <ol>
            <li>Entra en <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Calendar API</a>, crea un proyecto y pulsa Habilitar.</li>
            <li>En <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">Google Auth Platform</a> pon el nombre de la barbería y tu correo, y elige público Externo.</li>
            <li>En Público pulsa Publicar app. Si se queda en prueba, el permiso caduca a los 7 días.</li>
            <li>En Clientes crea uno de tipo Aplicación web y añade este URI de redireccionamiento autorizado: <Copiar texto={e.redireccion} /></li>
            <li>Copia aquí el ID y el secreto que te da Google.</li>
          </ol>
        </details>
        <label>ID de cliente<input required autoCapitalize="none" autoComplete="off" spellCheck={false} value={id} onChange={(x) => { setId(x.target.value); g.limpiar(); }} /></label>
        <label>
          Secreto de cliente
          <input type="password" autoComplete="off" required={!e.clientId || id.trim() !== e.clientId} value={secreto} onChange={(x) => { setSecreto(x.target.value); g.limpiar(); }} />
        </label>
        {e.clientId && <p className="nota">El secreto está guardado y no se muestra. Déjalo vacío para conservarlo.</p>}
        {g.estado}
        <div className="acciones"><Guardar g={g} texto="Guardar claves" /></div>
      </form>
    </>
  );
}

/* PayPal */
export function PayPal(p: Props) {
  const g = useGuardar(p);
  const pp = p.ajustes.paypal;
  const [id, setId] = useState(pp?.clientId ?? "");
  const [secreto, setSecreto] = useState("");
  const [activo, setActivo] = useState(pp?.activo ?? true);
  return (
    <form
      className="hoja"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const listo = activo ? "PayPal reconoce tus claves. Ya puedes cobrar en línea." : "Guardado. Por ahora solo se paga en el local.";
        if (await g.guardar("paypal", { clientId: id, clientSecret: secreto, activo }, listo)) setSecreto("");
      }}
    >
      <h2>Cobrar en línea</h2>
      <p>Tus clientes pagan con su cuenta de PayPal o con tarjeta a través de PayPal, y el dinero llega a tu cuenta Business.</p>
      <details open={!pp}>
        <summary>Cómo conseguir las claves</summary>
        <ol>
          <li>Entra con tu cuenta Business en <a href="https://developer.paypal.com/dashboard/applications/live" target="_blank" rel="noreferrer">PayPal Developer</a>.</li>
          <li>Arriba elige Live, no Sandbox.</li>
          <li>Pulsa Create App y ponle el nombre de la barbería.</li>
          <li>Copia aquí el Client ID y el Secret.</li>
        </ol>
      </details>
      <label>Client ID<input required autoCapitalize="none" autoComplete="off" spellCheck={false} value={id} onChange={(x) => { setId(x.target.value); g.limpiar(); }} /></label>
      <label>
        Secret
        <input type="password" autoComplete="off" required={!pp || id.trim() !== pp.clientId} value={secreto} onChange={(x) => { setSecreto(x.target.value); g.limpiar(); }} />
      </label>
      {pp && <p className="nota">El Secret está guardado y no se muestra. Déjalo vacío para conservarlo.</p>}
      <label className="interruptor">
        <input type="checkbox" checked={activo} onChange={(x) => { setActivo(x.target.checked); g.limpiar(); }} />
        <span>Ofrecer pago en línea</span>
      </label>
      <p className="nota">PayPal decide si muestra el pago con tarjeta según el país y la cuenta. Si no lo ofrece, la web lo dice y deja elegir otra forma de pago.</p>
      {g.estado}
      <div className="acciones">
        <Guardar g={g} texto="Guardar PayPal" />
        {pp && (
          <button
            type="button"
            className="enlace"
            disabled={g.guardando}
            onClick={async () => {
              if (confirm("Se borrarán las claves. Si alguien está pagando ahora mismo, su pago no se completará. ¿Quitar PayPal?") && (await g.guardar("paypal", null, "PayPal quitado. Solo se paga en el local."))) setId("");
            }}
          >
            Quitar PayPal
          </button>
        )}
      </div>
    </form>
  );
}

/* Contraseña */
export function Clave(p: Props) {
  const g = useGuardar(p);
  const [actual, setActual] = useState("");
  const [nuevaClave, setNueva] = useState("");
  return (
    <form
      className="hoja"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (await g.guardar("clave", { actual, nueva: nuevaClave }, "Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.")) {
          setActual("");
          setNueva("");
        }
      }}
    >
      {p.ajustes.claveFacil && <p className="error">Tu contraseña es de las primeras que prueba cualquiera. Quien entre aquí puede ver a tus clientes y cambiar la cuenta donde cobras.</p>}
      <label>Contraseña actual<input type="password" autoComplete="current-password" required value={actual} onChange={(e) => { setActual(e.target.value); g.limpiar(); }} /></label>
      <label>Contraseña nueva<input type="password" autoComplete="new-password" required minLength={8} maxLength={100} value={nuevaClave} onChange={(e) => { setNueva(e.target.value); g.limpiar(); }} /></label>
      <p className="nota">Mínimo 8 caracteres. Tres palabras y un número son fáciles de recordar y difíciles de adivinar.</p>
      {g.estado}
      <div className="acciones"><Guardar g={g} texto="Cambiar contraseña" /></div>
    </form>
  );
}
