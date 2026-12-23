"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Agenda } from "../../lib/agenda.ts";
import type { AjustesPanel } from "../../lib/panel.ts";
import { api, type ErrorAPI } from "../api.ts";
import { Citas, Dias } from "./Agenda.tsx";
import { Clave, Contacto, Especiales, Fotos, Google, Horas, PayPal, ReglasReserva, Servicios, TextosWeb } from "./Ajustes.tsx";

const SECCIONES = { agenda: "Agenda", servicios: "Servicios", horario: "Horario", web: "Mi web", google: "Google Calendar", paypal: "PayPal", clave: "Contraseña" };
type Seccion = keyof typeof SECCIONES;

export default function Panel() {
  const [ajustes, setAjustes] = useState<AjustesPanel | null>(null);
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [fase, setFase] = useState<"cargando" | "fuera" | "dentro">("cargando");
  const [seccion, setSeccion] = useState<Seccion>("agenda");
  const [error, setError] = useState("");
  const menu = useRef<HTMLElement>(null);

  const fallar = useCallback((e: unknown) => {
    const x = e as ErrorAPI;
    if (x.codigo === "sesion") {
      setAjustes(null);
      setAgenda(null);
      setFase("fuera");
    } else setError(x.message);
  }, []);
  const cargar = useCallback(async () => {
    setError("");
    try {
      setAjustes(await api<AjustesPanel>("/api/admin/ajustes"));
      setFase("dentro");
    } catch (e) {
      fallar(e);
    }
  }, [fallar]);
  useEffect(() => {
    cargar();
    const leer = () => {
      const h = location.hash.slice(1);
      setSeccion(Object.hasOwn(SECCIONES, h) ? (h as Seccion) : "agenda");
    };
    leer();
    addEventListener("hashchange", leer);
    return () => removeEventListener("hashchange", leer);
  }, [cargar]);

  const conectada = !!ajustes?.google.correo && !ajustes.google.caducado;
  // La agenda depende del horario y de la cuenta conectada.
  const horario = JSON.stringify([ajustes?.horario, ajustes?.especiales]);
  useEffect(() => {
    if (!conectada) return setAgenda(null);
    api<Agenda>("/api/admin/agenda").then(setAgenda, fallar);
  }, [conectada, horario, fallar]);

  // En celular el menú se desliza: que se vea la sección elegida.
  const dentro = !!ajustes;
  useEffect(() => {
    const el = menu.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el) menu.current!.scrollLeft = el.offsetLeft - (menu.current!.clientWidth - el.offsetWidth) / 2;
    scrollTo(0, 0);
  }, [seccion, dentro]);

  if (fase === "fuera") return <Entrar alEntrar={cargar} />;

  const pendientes: { seccion: Seccion; texto: string }[] = !ajustes ? [] : [
    ...(ajustes.servicios.length ? [] : [{ seccion: "servicios" as const, texto: "Añade tus servicios y precios" }]),
    ...(conectada ? [] : [{ seccion: "google" as const, texto: ajustes.google.caducado ? "Vuelve a conectar tu cuenta de Google" : "Conecta tu cuenta de Google para recibir reservas" }]),
    ...(ajustes.paypal ? [] : [{ seccion: "paypal" as const, texto: "Conecta PayPal si quieres cobrar en línea" }]),
    ...(ajustes.claveFacil ? [{ seccion: "clave" as const, texto: "Cambia la contraseña: la actual es muy fácil de adivinar" }] : []),
  ];
  const props = ajustes && { ajustes, alGuardar: setAjustes, alCaducar: fallar };

  return (
    <div className="admin">
      <header className="barra">
        <a href="/" className="marca">The Mashine Barbershop</a>
        <nav>
          <a href="/">Ver la web</a>
          {ajustes && (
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
      <div className="admin-cuerpo">
        <nav className="menu" aria-label="Secciones del panel" ref={menu}>
          {Object.entries(SECCIONES).map(([k, nombre]) => (
            <a key={k} href={`#${k}`} aria-current={k === seccion ? "page" : undefined}>
              {nombre}
              {pendientes.some((p) => p.seccion === k) && <i role="img" aria-label="pendiente" />}
            </a>
          ))}
        </nav>
        <main className="panel">
          <h1>{SECCIONES[seccion]}</h1>
          {error && (
            <p className="error" role="alert">
              {error} <button type="button" className="enlace" onClick={() => location.reload()}>Volver a cargar</button>
            </p>
          )}
          {!props ? (
            !error && <p className="buscando">Cargando tu panel…</p>
          ) : (
            // Todas quedan montadas: cambiar de sección no borra lo que estés escribiendo.
            <>
              <div className="seccion" hidden={seccion !== "agenda"}>
                {pendientes.length > 0 && (
                  <section className="hoja pendientes">
                    <h2>{conectada && ajustes.servicios.length ? "Te falta" : "Para abrir las reservas"}</h2>
                    <ul>
                      {pendientes.map((p) => <li key={p.seccion}><a href={`#${p.seccion}`}>{p.texto}</a></li>)}
                    </ul>
                  </section>
                )}
                {agenda ? (
                  <div className="panel-columnas">
                    <Citas agenda={agenda} alCambiar={setAgenda} alFallar={fallar} limpiar={() => setError("")} />
                    <Dias agenda={agenda} especiales={ajustes.especiales} alCambiar={setAgenda} alFallar={fallar} limpiar={() => setError("")} />
                  </div>
                ) : conectada ? (
                  !error && <p className="buscando">Cargando tu agenda…</p>
                ) : (
                  <p>Cuando conectes Google verás aquí tus citas y podrás marcar los días que no trabajas.</p>
                )}
              </div>
              <div className="seccion" hidden={seccion !== "servicios"}><Servicios {...props} /></div>
              <div className="seccion" hidden={seccion !== "horario"}><Especiales {...props} agenda={agenda} /><Horas {...props} /><ReglasReserva {...props} /></div>
              <div className="seccion" hidden={seccion !== "web"}><Fotos {...props} /><TextosWeb {...props} /><Contacto {...props} /></div>
              <div className="seccion" hidden={seccion !== "google"}><Google {...props} alCambiar={cargar} /></div>
              <div className="seccion" hidden={seccion !== "paypal"}><PayPal {...props} /></div>
              <div className="seccion" hidden={seccion !== "clave"}><Clave {...props} /></div>
            </>
          )}
        </main>
      </div>
    </div>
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
