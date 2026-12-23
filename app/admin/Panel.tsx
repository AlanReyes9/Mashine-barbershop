"use client";

import { useEffect, useState } from "react";
import type { Agenda, CitaPanel } from "../../lib/agenda.ts";
import { fechaLocal, textoDia, textoHora } from "../../lib/horario.ts";
import type { EstadoGoogle } from "../../lib/conexion.ts";
import type { Catalogo } from "../../lib/servicios.ts";
import { api, type ErrorAPI } from "../api.ts";

const PAGO = { local: "Paga en el local", retenida: "Pagando en línea", cobrando: "Verificar pago en PayPal", pagada: "Pagado" };
const fmt = (fecha: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", ...o }).format(new Date(`${fecha}T12:00:00Z`));
const largo = (f: string) => fmt(f, { weekday: "long", day: "numeric", month: "long" });
const dos = (n: number) => String(n).padStart(2, "0");

export default function Panel() {
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [google, setGoogle] = useState<EstadoGoogle | null>(null);
  const [fase, setFase] = useState<"cargando" | "fuera" | "dentro">("cargando");
  const [error, setError] = useState("");

  function fallar(e: unknown) {
    const x = e as ErrorAPI;
    if (x.codigo === "sesion") {
      setAgenda(null);
      setGoogle(null);
      setFase("fuera");
    } else setError(x.message);
  }
  async function cargar() {
    setError("");
    try {
      const g = await api<EstadoGoogle>("/api/admin/google");
      setGoogle(g);
      setFase("dentro");
      setAgenda(g.modo === "nada" || g.caducado ? null : await api<Agenda>("/api/admin/agenda"));
    } catch (e) {
      fallar(e);
    }
  }
  useEffect(() => {
    cargar();
  }, []);

  if (fase === "fuera") return <Entrar alEntrar={cargar} />;
  return (
    <>
      <header className="barra">
        <a href="/" className="marca">The Mashine Barbershop</a>
        <nav>
          <a href="/">Ver la web</a>
          {google && (
            <button
              type="button"
              className="enlace"
              onClick={async () => {
                await fetch("/api/admin/sesion", { method: "DELETE" }).catch(() => {});
                cargar();
              }}
            >
              Salir
            </button>
          )}
        </nav>
      </header>
      <main className="panel">
        <h1>Panel del barbero</h1>
        {error && (
          <p className="error" role="alert">
            {error}{" "}
            <button type="button" className="enlace" onClick={cargar}>Volver a cargar</button>
          </p>
        )}
        {google && <Google estado={google} alFallar={fallar} />}
        {agenda ? (
          <div className="panel-columnas">
            <Dias agenda={agenda} alCambiar={setAgenda} alFallar={fallar} limpiar={() => setError("")} />
            <Citas agenda={agenda} />
            <Servicios catalogo={agenda.catalogo} alGuardar={(catalogo) => setAgenda((a) => a && { ...a, catalogo })} alCaducar={fallar} />
          </div>
        ) : (
          !error && !google && <p>Cargando tu agenda…</p>
        )}
      </main>
    </>
  );
}

function Entrar({ alEntrar }: { alEntrar: () => Promise<void> }) {
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <main className="entrar">
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError("");
          setEnviando(true);
          try {
            await api("/api/admin/sesion", { clave });
            await alEntrar();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setEnviando(false);
          }
        }}
      >
        <h1>Panel del barbero</h1>
        <label>
          Contraseña
          <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
        <a href="/">Volver a la web</a>
      </form>
    </main>
  );
}

const VUELTA: Record<string, string> = {
  cancelado: "No diste el permiso, así que no se conectó ninguna cuenta.",
  permiso: "Faltó marcar el permiso del calendario. Conecta otra vez y deja marcada esa casilla.",
  api: "Google rechazó el acceso al calendario. Activa Google Calendar API en tu proyecto de Google Cloud y conecta otra vez.",
  sesion: "La conexión tardó demasiado. Inténtalo otra vez.",
  fallo: "Google no completó la conexión. Inténtalo otra vez.",
};

function Google({ estado, alFallar }: { estado: EstadoGoogle; alFallar: (e: unknown) => void }) {
  const [vuelta, setVuelta] = useState("");
  const [saliendo, setSaliendo] = useState(false);
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("google");
    if (!v) return;
    setVuelta(v);
    history.replaceState(null, "", "/admin");
  }, []);
  const conectada = estado.correo && !estado.caducado;

  async function desconectar() {
    if (!confirm("La web dejará de aceptar reservas hasta que conectes una cuenta. Las citas que ya están en tu calendario se quedan ahí. ¿Desconectar?")) return;
    setSaliendo(true);
    try {
      await api("/api/admin/google", {});
      location.reload();
    } catch (e) {
      setSaliendo(false);
      alFallar(e);
    }
  }

  return (
    <section className="hoja google">
      <div>
        <h2>Google Calendar</h2>
        {conectada ? (
          <p>Las citas se guardan en el calendario de <strong>{estado.correo}</strong>.</p>
        ) : !estado.configurado ? (
          <>
            <p>
              Falta registrar la web en Google Cloud. Crea un ID de cliente de OAuth de tipo «Aplicación web» y guarda
              GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Vercel. Como URI de redireccionamiento autorizado pon:
            </p>
            <p><code>{estado.redireccion}</code></p>
          </>
        ) : estado.caducado ? (
          <p>Google ya no acepta el permiso de {estado.correo} y la web no puede tomar reservas. Conecta la cuenta otra vez.</p>
        ) : (
          <p>Inicia sesión con la cuenta donde quieres recibir las citas y acepta el permiso del calendario.</p>
        )}
        {vuelta === "ok" && conectada && <p className="estado" role="status">Cuenta conectada. Las reservas ya son reales.</p>}
        {VUELTA[vuelta] && <p className="error" role="alert">{VUELTA[vuelta]}</p>}
      </div>
      {estado.configurado && (
        <div className="acciones">
          <a className={conectada ? "boton secundario" : "boton"} href="/api/admin/google/conectar">
            {conectada ? "Cambiar de cuenta" : "Conectar con Google"}
          </a>
          {estado.correo && (
            <button type="button" className="enlace" disabled={saliendo} onClick={desconectar}>Desconectar</button>
          )}
        </div>
      )}
    </section>
  );
}

function Dias({ agenda, alCambiar, alFallar, limpiar }: {
  agenda: Agenda;
  alCambiar: (a: Agenda) => void;
  alFallar: (e: unknown) => void;
  limpiar: () => void;
}) {
  const [mes, setMes] = useState(agenda.hoy.slice(0, 7));
  const [guardando, setGuardando] = useState("");
  const [aviso, setAviso] = useState("");

  const [a, m] = mes.split("-").map(Number);
  const hueco = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7; // semana desde el lunes
  const dias = Array.from({ length: new Date(Date.UTC(a, m, 0)).getUTCDate() }, (_, i) => `${mes}-${dos(i + 1)}`);
  const mover = (n: number) => setMes(new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7));
  const porDia = new Map<string, number>();
  for (const c of agenda.citas) {
    const f = fechaLocal(Date.parse(c.inicio));
    porDia.set(f, (porDia.get(f) ?? 0) + 1);
  }
  const citasDe = (f: string) => {
    const n = porDia.get(f) ?? 0;
    return n === 1 ? "1 cita" : `${n} citas`;
  };
  const proximos = Object.entries(agenda.cerrados).filter(([, o]) => o === "panel").map(([f]) => f).sort();

  async function cambiar(fecha: string, cerrado: boolean) {
    limpiar();
    setAviso("");
    setGuardando(fecha);
    try {
      const nueva = await api<Agenda>("/api/admin/dias", { fecha, cerrado });
      alCambiar(nueva);
      const quedan = nueva.citas.filter((c) => fechaLocal(Date.parse(c.inicio)) === fecha).length;
      setAviso(
        !cerrado
          ? `El ${largo(fecha)} vuelve a estar abierto.`
          : quedan
            ? `El ${largo(fecha)} queda cerrado, pero ya tenías ${quedan === 1 ? "1 cita" : `${quedan} citas`} ese día. No se cancelan solas: avisa a tus clientes.`
            : `El ${largo(fecha)} queda cerrado. Nadie podrá reservar ese día.`,
      );
    } catch (e) {
      alFallar(e);
    } finally {
      setGuardando("");
    }
  }

  return (
    <section className="hoja">
      <h2>Días que no trabajas</h2>
      <p>Toca un día para cerrarlo o volver a abrirlo. El cambio se aplica al momento en la web.</p>
      <div className="mes">
        <button type="button" onClick={() => mover(-1)} disabled={mes <= agenda.hoy.slice(0, 7)} aria-label="Mes anterior">‹</button>
        <h3 aria-live="polite">{fmt(`${mes}-01`, { month: "long", year: "numeric" })}</h3>
        <button type="button" onClick={() => mover(1)} disabled={mes >= agenda.hasta.slice(0, 7)} aria-label="Mes siguiente">›</button>
      </div>
      <div className="calendario">
        {["lun", "mar", "mié", "jue", "vie", "sáb", "dom"].map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {dias.map((f, i) => {
          const origen = agenda.cerrados[f];
          const fuera = f < agenda.hoy || f > agenda.hasta;
          return (
            <button
              key={f}
              type="button"
              style={i === 0 ? { gridColumnStart: hueco + 1 } : undefined}
              className={f === agenda.hoy ? "hoy" : undefined}
              aria-pressed={!!origen}
              aria-label={`${largo(f)}${origen ? ", cerrado" : ""}${porDia.has(f) ? `, ${citasDe(f)}` : ""}`}
              disabled={fuera || origen === "calendario" || !!guardando}
              onClick={() => cambiar(f, !origen)}
            >
              {i + 1}
              <small>{guardando === f ? "…" : origen ? "Cerrado" : porDia.has(f) ? citasDe(f) : ""}</small>
            </button>
          );
        })}
      </div>
      <p role="status" className="estado">{aviso}</p>
      {Object.values(agenda.cerrados).includes("calendario") && (
        <p>Hay días cerrados por un evento tuyo en Google Calendar. Para abrirlos, borra ese evento allí.</p>
      )}
      {proximos.length > 0 && (
        <>
          <h3>Próximos días libres</h3>
          <ul className="libres">
            {proximos.map((f) => (
              <li key={f}>
                {largo(f)}
                <button type="button" className="enlace" disabled={!!guardando} onClick={() => cambiar(f, false)} aria-label={`Abrir el ${largo(f)}`}>
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Citas({ agenda }: { agenda: Agenda }) {
  const grupos = new Map<string, CitaPanel[]>();
  for (const c of agenda.citas) {
    const f = fechaLocal(Date.parse(c.inicio));
    grupos.set(f, [...(grupos.get(f) ?? []), c]);
  }
  return (
    <section className="hoja">
      <h2>Próximas citas</h2>
      {grupos.size === 0 && <p>Todavía no hay citas. Cuando alguien reserve, aparecerá aquí.</p>}
      {[...grupos].map(([f, citas]) => (
        <div key={f} className="grupo">
          <h3>
            {f === agenda.hoy ? "Hoy" : textoDia(citas[0].inicio)}
            {agenda.cerrados[f] && <span> (día cerrado)</span>}
          </h3>
          <ul>
            {citas.map((c) => (
              <li key={c.id}>
                <strong>{textoHora(c.inicio)}</strong>
                <div>
                  {c.nombre}
                  <span>{c.servicio}. {PAGO[c.estado]}.</span>
                </div>
                <a href={`https://wa.me/${c.telefono}`} aria-label={`Escribir a ${c.nombre} por WhatsApp`}>WhatsApp</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

type Fila = { clave: string; id?: string; nombre: string; minutos: string; dop: string; usd: string };
const aFilas = (c: Catalogo): Fila[] =>
  c.servicios.map((s) => ({ clave: s.id, id: s.id, nombre: s.nombre, minutos: `${s.minutos}`, dop: `${s.dop}`, usd: `${s.usd}` }));

function Servicios({ catalogo, alGuardar, alCaducar }: {
  catalogo: Catalogo;
  alGuardar: (c: Catalogo) => void;
  alCaducar: (e: unknown) => void;
}) {
  const [filas, setFilas] = useState(() => aFilas(catalogo));
  const [cambios, setCambios] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  function editar(nuevas: Fila[]) {
    setFilas(nuevas);
    setCambios(true);
    setAviso("");
    setError("");
  }
  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const nuevo = await api<Catalogo>("/api/admin/servicios", {
        servicios: filas.map((f) => ({ id: f.id, nombre: f.nombre, minutos: Number(f.minutos), dop: Number(f.dop), usd: Number(f.usd) })),
      });
      setFilas(aFilas(nuevo));
      setCambios(false);
      setAviso("Servicios guardados. Ya se ven en la web.");
      alGuardar(nuevo);
    } catch (e) {
      if ((e as ErrorAPI).codigo === "sesion") alCaducar(e);
      else setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="hoja servicios-panel" onSubmit={guardar}>
      <h2>Servicios que ofreces</h2>
      <p>
        El cliente paga en pesos en el local y en dólares si paga en línea, porque PayPal no acepta pesos dominicanos.
        Las citas ya reservadas conservan su precio.
      </p>
      {catalogo.ejemplo && <p className="estado">Estos servicios son de ejemplo. Pon los tuyos y guárdalos.</p>}
      <ul>
        {filas.map((f, i) => {
          const campo = (k: "nombre" | "minutos" | "dop" | "usd", etiqueta: string, extra: object) => (
            <label className={k}>
              {etiqueta}
              <input required value={f[k]} onChange={(e) => editar(filas.map((x) => (x === f ? { ...x, [k]: e.target.value } : x)))} {...extra} />
            </label>
          );
          return (
            <li key={f.clave} role="group" aria-label={f.nombre || `Servicio ${i + 1}`}>
              {campo("nombre", "Servicio", { minLength: 2, maxLength: 40 })}
              {campo("minutos", "Minutos", { type: "number", min: 5, max: 240, step: 5 })}
              {campo("dop", "Precio RD$", { type: "number", min: 1, max: 100000, step: 1 })}
              {campo("usd", "Precio US$", { type: "number", min: 1, max: 2000, step: 0.01 })}
              <button type="button" className="enlace" disabled={filas.length === 1} onClick={() => editar(filas.filter((x) => x !== f))} aria-label={`Quitar ${f.nombre || `servicio ${i + 1}`}`}>
                Quitar
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <p role="status" className="estado">{aviso}</p>
      <div className="acciones">
        <button
          type="button"
          className="boton secundario"
          disabled={filas.length >= 20}
          onClick={() => editar([...filas, { clave: `nuevo-${Date.now()}`, nombre: "", minutos: "30", dop: "", usd: "" }])}
        >
          Añadir servicio
        </button>
        <button className="boton" disabled={guardando || (!cambios && !catalogo.ejemplo)}>
          {guardando ? "Guardando…" : "Guardar servicios"}
        </button>
      </div>
    </form>
  );
}
