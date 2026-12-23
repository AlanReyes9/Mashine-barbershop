"use client";

import { useEffect, useRef, useState } from "react";
import type { Cita } from "../lib/citas.ts";
import { textoDia, textoHora } from "../lib/horario.ts";
import { NEGOCIO, SERVICIOS } from "../lib/negocio.ts";

type Props = { fechas: string[]; paypal: string | null; disponible: boolean; preciosDeEjemplo: boolean };
type Acciones = { restart: () => void };
type Botones = { render: (el: HTMLElement) => Promise<void>; close: () => Promise<void> };
type SDK = {
  Buttons: (o: {
    style: object;
    createOrder: () => Promise<string>;
    onApprove: (d: { orderID: string }, a: Acciones) => Promise<void>;
    onCancel: (d: { orderID?: string }) => void;
    onError: (e: unknown) => void;
  }) => Botones;
};

class ErrorAPI extends Error {
  codigo?: string;
}

async function api<T>(ruta: string, cuerpo?: object): Promise<T> {
  let r: Response;
  try {
    r = await fetch(ruta, cuerpo && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorAPI("No hay conexión. Revisa tu internet e inténtalo otra vez.");
  }
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const e = new ErrorAPI(d.error ?? "Algo falló. Inténtalo otra vez.");
  e.codigo = d.codigo;
  throw e;
}

let cargaSDK: Promise<SDK> | undefined;
function cargarPayPal(clientId: string) {
  return (cargaSDK ??= new Promise<SDK>((ok, mal) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD`;
    s.onload = () => ok((window as unknown as { paypal: SDK }).paypal);
    s.onerror = () => {
      cargaSDK = undefined;
      s.remove();
      mal(new Error("PayPal no cargó"));
    };
    document.head.append(s);
  }));
}

const dia = (fecha: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", ...o }).format(new Date(`${fecha}T12:00:00Z`));

const TRAMOS: [string, (h: number) => boolean][] = [
  ["Mañana", (h) => h < 12],
  ["Tarde", (h) => h >= 12 && h < 18],
  ["Noche", (h) => h >= 18],
];
const horaRD = (iso: string) => (new Date(iso).getUTCHours() + 20) % 24;

export default function Reserva({ fechas, paypal, disponible, preciosDeEjemplo }: Props) {
  const [servicioId, setServicio] = useState(SERVICIOS[0].id);
  const [fecha, setFecha] = useState(fechas[0]);
  const [horas, setHoras] = useState<string[] | null>(null);
  const [fallo, setFallo] = useState("");
  const [inicio, setInicio] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [pago, setPago] = useState<"local" | "paypal">(paypal ? "paypal" : "local");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cita, setCita] = useState<Cita | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);

  const servicio = SERVICIOS.find((s) => s.id === servicioId)!;
  const listo = !!inicio && nombre.trim().length > 1 && telefono.replace(/\D/g, "").length >= 10;

  useEffect(() => {
    if (!disponible) return;
    let vigente = true;
    setHoras(null);
    setFallo("");
    api<{ horas: string[] }>(`/api/disponibilidad?servicio=${servicioId}&fecha=${fecha}`)
      .then((d) => {
        if (!vigente) return;
        setHoras(d.horas);
        setInicio((i) => (d.horas.includes(i) ? i : ""));
      })
      .catch((e: Error) => vigente && setFallo(e.message));
    return () => {
      vigente = false;
    };
  }, [servicioId, fecha, vuelta, disponible]);

  useEffect(() => {
    if (cita) titulo.current?.focus();
  }, [cita]);

  function mostrarError(e: unknown) {
    const x = e as ErrorAPI;
    setError(x.message);
    if (x.codigo === "ocupada" || x.codigo === "caducada") {
      setInicio("");
      setVuelta((v) => v + 1);
    }
  }

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (pago === "paypal" && paypal !== "demo") return;
    setError("");
    setEnviando(true);
    try {
      setCita((await api<{ cita: Cita }>("/api/citas", { servicio: servicioId, inicio, nombre, telefono, pago })).cita);
    } catch (e) {
      mostrarError(e);
    } finally {
      setEnviando(false);
    }
  }

  if (cita) return <Confirmada cita={cita} titulo={titulo} otra={() => {
    setCita(null);
    setInicio("");
    setVuelta((v) => v + 1);
  }} />;

  if (!disponible)
    return (
      <section className="puerta">
        <h2>Reserva por WhatsApp</h2>
        <p>La reserva en línea estará lista pronto. Mientras tanto, escríbenos y te apartamos la hora.</p>
        <a className="boton" href={`https://wa.me/${NEGOCIO.whatsapp}`}>Escribir al {NEGOCIO.telefono}</a>
      </section>
    );

  return (
    <form className="puerta" onSubmit={enviar}>
      <h2>Reserva tu cita</h2>

      <fieldset>
        <legend>Servicio</legend>
        <div className="servicios">
          {SERVICIOS.map((s) => (
            <label key={s.id} className="opcion">
              <input type="radio" name="servicio" checked={s.id === servicioId} onChange={() => setServicio(s.id)} />
              <span className="nombre">{s.nombre}</span>
              <span className="precio">RD${s.dop.toLocaleString("en-US")}</span>
              <span className="detalle">{s.minutos} minutos</span>
            </label>
          ))}
        </div>
        {preciosDeEjemplo && <p className="nota">Precios de ejemplo. Confírmalos por WhatsApp.</p>}
      </fieldset>

      <fieldset>
        <legend>Día</legend>
        <div className="dias">
          {fechas.map((f, i) => (
            <label key={f} className="opcion">
              <input type="radio" name="fecha" checked={f === fecha} onChange={() => setFecha(f)}
                aria-label={dia(f, { weekday: "long", day: "numeric", month: "long" })} />
              <span>{i === 0 ? "Hoy" : dia(f, { weekday: "short" }).replace(".", "")}</span>
              <strong>{dia(f, { day: "numeric" })}</strong>
              <span>{dia(f, { month: "short" }).replace(".", "")}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset aria-busy={!horas && !fallo}>
        <legend>Hora</legend>
        <div className="horas" aria-live="polite">
          {fallo ? (
            <p>
              {fallo}{" "}
              <button type="button" className="enlace" onClick={() => setVuelta((v) => v + 1)}>Volver a cargar</button>
            </p>
          ) : !horas ? (
            <p>Buscando horas libres…</p>
          ) : horas.length === 0 ? (
            <p>No quedan horas libres este día. Prueba con otro.</p>
          ) : (
            TRAMOS.map(([tramo, dentro]) => {
              const lista = horas.filter((h) => dentro(horaRD(h)));
              return lista.length > 0 && (
                <div key={tramo} className="tramo" role="group" aria-label={tramo}>
                  <p>{tramo}</p>
                  <div>
                    {lista.map((h) => (
                      <label key={h} className="opcion">
                        <input type="radio" name="hora" checked={h === inicio} onChange={() => setInicio(h)} />
                        <span>{textoHora(h)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend>Tus datos</legend>
        <div className="datos">
          <label>
            Nombre
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={60} required />
          </label>
          <label>
            Teléfono o WhatsApp
            <input value={telefono} onChange={(e) => setTelefono(e.target.value)} type="tel" autoComplete="tel" maxLength={20} required />
          </label>
        </div>
      </fieldset>

      {paypal && (
        <fieldset>
          <legend>Pago</legend>
          <div className="pagos">
            <label className="opcion">
              <input type="radio" name="pago" checked={pago === "paypal"} onChange={() => setPago("paypal")} />
              <span className="nombre">PayPal, ahora</span>
              <span className="detalle">US${servicio.usd.toFixed(2)}</span>
            </label>
            <label className="opcion">
              <input type="radio" name="pago" checked={pago === "local"} onChange={() => setPago("local")} />
              <span className="nombre">En el local</span>
              <span className="detalle">RD${servicio.dop.toLocaleString("en-US")}</span>
            </label>
          </div>
        </fieldset>
      )}

      <div className="cierre">
        <p className="resumen" aria-live="polite">
          {inicio ? (
            <>
              {servicio.nombre}, {textoDia(inicio)} a las {textoHora(inicio)}
              {!listo && <span>Escribe tu nombre y teléfono para continuar.</span>}
            </>
          ) : "Elige una hora para continuar."}
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        {pago === "paypal" && paypal && paypal !== "demo" ? (
          listo && (
            <PayPal
              clientId={paypal}
              datos={{ servicio: servicioId, inicio, nombre, telefono }}
              alPagar={setCita}
              alFallar={mostrarError}
              limpiar={() => setError("")}
            />
          )
        ) : (
          <button className="boton" disabled={!listo || enviando}>
            {enviando ? "Reservando…" : pago === "paypal" ? "Simular pago y reservar" : "Reservar cita"}
          </button>
        )}
      </div>
      <Versiculo />
    </form>
  );
}

function PayPal({ clientId, datos, alPagar, alFallar, limpiar }: {
  clientId: string;
  datos: object;
  alPagar: (c: Cita) => void;
  alFallar: (e: unknown) => void;
  limpiar: () => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const actual = useRef({ datos, alPagar, alFallar, limpiar });
  actual.current = { datos, alPagar, alFallar, limpiar };
  const [estado, setEstado] = useState<"cargando" | "listo" | "confirmando">("cargando");

  useEffect(() => {
    let botones: Botones | undefined;
    let vivo = true;
    // PayPal repite en onError lo que lanzan createOrder y onApprove; así no se pisa el mensaje.
    let avisado = false;
    let orden: string | undefined;
    const soltar = () => {
      if (orden) api("/api/paypal/cancelar", { orden }).catch(() => {});
      orden = undefined;
    };
    cargarPayPal(clientId)
      .then((sdk) => {
        if (!vivo || !caja.current) return;
        botones = sdk.Buttons({
          style: { layout: "vertical", shape: "rect", label: "pay" },
          createOrder: async () => {
            avisado = false;
            actual.current.limpiar();
            try {
              orden = (await api<{ orden: string }>("/api/paypal/orden", actual.current.datos)).orden;
              return orden;
            } catch (e) {
              avisado = true;
              actual.current.alFallar(e);
              throw e;
            }
          },
          onApprove: async ({ orderID }, acciones) => {
            setEstado("confirmando");
            try {
              const { cita } = await api<{ cita: Cita }>("/api/paypal/capturar", { orden: orderID });
              actual.current.alPagar(cita);
            } catch (e) {
              setEstado("listo");
              avisado = true;
              actual.current.alFallar(e);
              if ((e as ErrorAPI).codigo === "rechazado") return acciones.restart();
            }
          },
          onCancel: soltar,
          onError: (e) => {
            console.error(e);
            soltar();
            if (!avisado) actual.current.alFallar(new Error("PayPal tuvo un problema. Inténtalo otra vez."));
          },
        });
        return botones.render(caja.current).then(() => vivo && setEstado("listo"));
      })
      .catch(() => vivo && actual.current.alFallar(new Error("PayPal no cargó. Recarga la página o elige pagar en el local.")));
    return () => {
      vivo = false;
      botones?.close().catch(() => {});
    };
  }, [clientId]);

  return (
    <>
      {estado === "cargando" && <p>Cargando PayPal…</p>}
      {estado === "confirmando" && <p role="status">Confirmando tu pago. No cierres esta página.</p>}
      <div className="paypal" ref={caja} />
    </>
  );
}

function Confirmada({ cita, titulo, otra }: { cita: Cita; titulo: React.RefObject<HTMLHeadingElement | null>; otra: () => void }) {
  const cuando = `${textoDia(cita.inicio)} a las ${textoHora(cita.inicio)}`;
  const mensaje = `Hola, soy ${cita.nombre}. Reservé ${cita.servicio} para el ${cuando}.`;
  return (
    <section className="puerta confirmada">
      <h2 ref={titulo} tabIndex={-1}>Tu cita está reservada</h2>
      <p className="cuando">{cuando}</p>
      <dl>
        <div><dt>Servicio</dt><dd>{cita.servicio}</dd></div>
        <div><dt>A nombre de</dt><dd>{cita.nombre}</dd></div>
        <div>
          <dt>Pago</dt>
          <dd>{{ pagado: "Pagado por PayPal", local: "Se paga en el local", revision: "PayPal lo está revisando" }[cita.pago]}</dd>
        </div>
      </dl>
      <p>Si necesitas cambiarla o cancelarla, avísanos por WhatsApp.</p>
      <a className="boton" href={`https://wa.me/${NEGOCIO.whatsapp}?text=${encodeURIComponent(mensaje)}`}>Escribir por WhatsApp</a>
      <button type="button" className="enlace" onClick={otra}>Reservar otra cita</button>
      <Versiculo />
    </section>
  );
}

const Versiculo = () => (
  <blockquote className="versiculo">
    No temas, porque yo estoy contigo; no te angusties, porque yo soy tu Dios. Te fortaleceré y te ayudaré; te sostendré
    con la diestra de mi justicia.
    <cite>Isaías 41:10</cite>
  </blockquote>
);
