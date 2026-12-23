"use client";

import { useEffect, useRef, useState } from "react";
import type { Cita } from "../lib/citas.ts";
import { textoDia, textoHora } from "../lib/horario.ts";
import { COMISION, LINEA_COMISION, LINEA_FIJA, numeroCompleto, type Servicio } from "../lib/negocio.ts";
import { api, type ErrorAPI } from "./api.ts";

type Props = { fechas: string[]; paypal: string | null; servicios: Servicio[]; abierta: boolean; telefono: string };
type Acciones = { restart: () => void };
type Fuente = "card" | "paypal";
type Botones = { isEligible: () => boolean; render: (el: HTMLElement) => Promise<void>; close: () => Promise<void> };
type SDK = {
  Buttons: (o: {
    fundingSource: Fuente;
    style: object;
    createOrder: () => Promise<string>;
    onApprove: (d: { orderID: string }, a: Acciones) => Promise<void>;
    onError: (e: unknown) => void;
  }) => Botones;
};

let cargaSDK: Promise<SDK> | undefined;
function cargarPayPal(clientId: string) {
  return (cargaSDK ??= new Promise<SDK>((ok, mal) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&locale=es_DO`;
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

export default function Reserva({ fechas, paypal, servicios, abierta: disponible, telefono: telefonoLocal }: Props) {
  const [servicioId, setServicio] = useState(servicios[0]?.id);
  const [fecha, setFecha] = useState(fechas[0]);
  const [cerrados, setCerrados] = useState<string[] | null>(null);
  const [horas, setHoras] = useState<string[] | null>(null);
  const [fallo, setFallo] = useState("");
  const [inicio, setInicio] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [pago, setPago] = useState<"tarjeta" | "paypal" | "local">(paypal ? "tarjeta" : "local");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cita, setCita] = useState<Cita | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [cambio, setCambio] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);

  const servicio = servicios.find((s) => s.id === servicioId)!;
  const enLinea = pago !== "local";
  const listo = !!inicio && nombre.trim().length > 1 && telefono.replace(/\D/g, "").length >= 10;

  // Días que el barbero cerró. Si no se pueden leer se sigue igual: el servidor
  // no ofrece horas ni acepta citas en un día cerrado.
  useEffect(() => {
    if (!disponible) return;
    api<{ cerrados: string[] }>("/api/dias")
      .then((d) => {
        setCerrados(d.cerrados);
        setFecha((f) => (d.cerrados.includes(f) ? (fechas.find((x) => !d.cerrados.includes(x)) ?? f) : f));
      })
      .catch(() => setCerrados([]));
  }, [vuelta, disponible, fechas]);

  useEffect(() => {
    if (!disponible || !cerrados) return;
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
  }, [servicioId, fecha, vuelta, disponible, cerrados]);

  // Solo para enseñar el cargo fijo en pesos; lo que se cobra lo calcula el servidor.
  useEffect(() => {
    if (paypal) api<{ pesos: number }>("/api/cambio").then((d) => setCambio(d.pesos), () => {});
  }, [paypal]);

  useEffect(() => {
    if (!cita) return;
    titulo.current?.focus({ preventScroll: true });
    titulo.current?.closest(".reservar")?.scrollIntoView({ block: "start" });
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
    if (enLinea) return;
    setError("");
    setEnviando(true);
    try {
      setCita((await api<{ cita: Cita }>("/api/citas", { servicio: servicioId, inicio, nombre, telefono })).cita);
    } catch (e) {
      mostrarError(e);
    } finally {
      setEnviando(false);
    }
  }

  if (cita) return <Confirmada cita={cita} telefono={telefonoLocal} titulo={titulo} otra={() => {
    setCita(null);
    setInicio("");
    setVuelta((v) => v + 1);
  }} />;

  if (!disponible)
    return (
      <div className="hoja confirmada">
        <h2>Reserva por WhatsApp</h2>
        <p>Escríbenos el servicio y la hora que quieres, y te apartamos la silla.</p>
        {servicios.length > 0 && (
          <dl>
            {servicios.map((s) => (
              <div key={s.id}><dt>{s.nombre}</dt><dd>RD${s.dop.toLocaleString("en-US")}</dd></div>
            ))}
          </dl>
        )}
        <a className="boton" href={`https://wa.me/${numeroCompleto(telefonoLocal)}`}>Escribir al {telefonoLocal}</a>
      </div>
    );

  const rd = (n: number) => `RD$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const comision = (servicio.dop * COMISION.porciento) / 100;
  const fija = COMISION.fija * cambio;

  return (
    <form className="reserva" onSubmit={enviar}>
      <div className="hoja">
        <h2>Reserva tu cita</h2>

        <fieldset>
          <legend>Servicio</legend>
          <div className="servicios">
            {servicios.map((s) => (
              <label key={s.id} className="opcion">
                <input type="radio" name="servicio" checked={s.id === servicioId} onChange={() => setServicio(s.id)} />
                <span className="nombre">{s.nombre}</span>
                <span className="precio">RD${s.dop.toLocaleString("en-US")}</span>
                <span className="detalle">{s.minutos} minutos</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Día</legend>
          <div className="dias">
            {fechas.map((f, i) => {
              const cerrado = !!cerrados?.includes(f);
              return (
                <label key={f} className="opcion">
                  <input type="radio" name="fecha" checked={f === fecha && !cerrado} disabled={cerrado} onChange={() => setFecha(f)}
                    aria-label={dia(f, { weekday: "long", day: "numeric", month: "long" }) + (cerrado ? ", cerrado" : "")} />
                  <span>{i === 0 ? "Hoy" : dia(f, { weekday: "short" }).replace(".", "")}</span>
                  <strong>{dia(f, { day: "numeric" })}</strong>
                  <span>{cerrado ? "Cerrado" : dia(f, { month: "short" }).replace(".", "")}</span>
                </label>
              );
            })}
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
              <p className="buscando">Buscando horas libres…</p>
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
      </div>

      <div className="resumen">
        <h2>Tu cita</h2>
        <div className="elegido" aria-live="polite">
          <p>{servicio.nombre}, {servicio.minutos} minutos</p>
          <p>{inicio ? `${textoDia(inicio)}, ${textoHora(inicio)}` : "Elige una hora"}</p>
        </div>

        {paypal && (
          <fieldset>
            <legend>Forma de pago</legend>
            <div className="pagos">
              {([["tarjeta", "Tarjeta de crédito o débito"], ["paypal", "Cuenta de PayPal"], ["local", "En el local"]] as const).map(([v, texto]) => (
                <label key={v} className="opcion">
                  <input type="radio" name="pago" checked={pago === v} onChange={() => { setPago(v); setError(""); }} />
                  {texto}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="cuenta">
          {enLinea && (
            <dl>
              <div><dt>{servicio.nombre}</dt><dd>{rd(servicio.dop)}</dd></div>
              <div><dt>{LINEA_COMISION}</dt><dd>{rd(comision)}</dd></div>
              <div><dt>{LINEA_FIJA}</dt><dd>{cambio > 0 && rd(fija)}</dd></div>
            </dl>
          )}
          <p className="total">
            <span>Total</span>
            <strong>{rd(enLinea ? Math.round(servicio.dop + comision + fija) : servicio.dop)}</strong>
          </p>
        </div>
        {enLinea && <p className="nota">PayPal cobra el equivalente en dólares al cambio del día. No necesitas cuenta para pagar con tarjeta. Tu cita queda reservada cuando se completa el pago.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {enLinea && paypal ? (
          listo ? (
            <PayPal
              key={pago}
              fuente={pago === "tarjeta" ? "card" : "paypal"}
              clientId={paypal}
              datos={{ servicio: servicioId, inicio, nombre, telefono }}
              alPagar={setCita}
              alFallar={mostrarError}
              limpiar={() => setError("")}
            />
          ) : (
            <p>Elige una hora y escribe tus datos para pagar.</p>
          )
        ) : (
          <>
            <button className="boton" disabled={!listo || enviando}>
              {enviando ? "Reservando…" : "Reservar cita"}
            </button>
            {!listo && <p className="nota">{inicio ? "Escribe tu nombre y teléfono para continuar." : "Elige una hora para continuar."}</p>}
          </>
        )}
      </div>
    </form>
  );
}

function PayPal({ fuente, clientId, datos, alPagar, alFallar, limpiar }: {
  fuente: Fuente;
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
    let reserva = "";
    cargarPayPal(clientId)
      .then((sdk) => {
        if (!vivo || !caja.current) return;
        botones = sdk.Buttons({
          fundingSource: fuente,
          style: { shape: "rect", height: 48 },
          createOrder: async () => {
            avisado = false;
            actual.current.limpiar();
            try {
              const d = await api<{ orden: string; reserva: string }>("/api/paypal/orden", actual.current.datos);
              reserva = d.reserva;
              return d.orden;
            } catch (e) {
              avisado = true;
              actual.current.alFallar(e);
              throw e;
            }
          },
          onApprove: async ({ orderID }, acciones) => {
            setEstado("confirmando");
            try {
              const { cita } = await api<{ cita: Cita }>("/api/paypal/capturar", { orden: orderID, reserva });
              actual.current.alPagar(cita);
            } catch (e) {
              setEstado("listo");
              avisado = true;
              actual.current.alFallar(e);
              if ((e as ErrorAPI).codigo === "rechazado") return acciones.restart();
            }
          },
          onError: (e) => {
            console.error(e);
            setEstado("listo");
            if (!avisado) actual.current.alFallar(new Error("PayPal tuvo un problema. Inténtalo otra vez."));
          },
        });
        if (!botones.isEligible()) {
          setEstado("listo");
          actual.current.alFallar(
            new Error(
              fuente === "card"
                ? "PayPal no ofrece el pago directo con tarjeta en este momento. Elige Cuenta de PayPal o En el local."
                : "PayPal no está disponible en este momento. Elige otra forma de pago.",
            ),
          );
          return;
        }
        return botones.render(caja.current).then(() => vivo && setEstado("listo"));
      })
      .catch(() => vivo && actual.current.alFallar(new Error("PayPal no cargó. Recarga la página o elige En el local.")));
    return () => {
      vivo = false;
      botones?.close().catch(() => {});
    };
  }, [clientId, fuente]);

  return (
    <>
      {estado === "cargando" && <p>Cargando PayPal…</p>}
      {estado === "confirmando" && <p role="status">Confirmando tu pago. No cierres esta página.</p>}
      <div className="paypal" ref={caja} />
    </>
  );
}

function Confirmada({ cita, telefono, titulo, otra }: { cita: Cita; telefono: string; titulo: React.RefObject<HTMLHeadingElement | null>; otra: () => void }) {
  const cuando = `${textoDia(cita.inicio)} a las ${textoHora(cita.inicio)}`;
  const mensaje = `Hola, soy ${cita.nombre}. Reservé ${cita.servicio} para el ${cuando}.`;
  return (
    <div className="hoja confirmada">
      <svg className="hecho" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
        <circle cx="32" cy="32" r="32" />
        <path d="M19 33l9 9 18-20" pathLength="1" />
      </svg>
      <h2 ref={titulo} tabIndex={-1}>Tu cita está reservada</h2>
      <p className="cuando">{cuando}</p>
      <dl>
        <div><dt>Servicio</dt><dd>{cita.servicio}</dd></div>
        <div><dt>A nombre de</dt><dd>{cita.nombre}</dd></div>
        <div>
          <dt>Pago</dt>
          <dd>{{ pagado: "Pagado en línea", local: "Se paga en el local", revision: "PayPal lo está revisando" }[cita.pago]}</dd>
        </div>
        {cita.desglose && (
          <>
            <div className="linea"><dt>{cita.servicio}</dt><dd>US${cita.desglose.precio}</dd></div>
            <div><dt>{LINEA_COMISION}</dt><dd>US${cita.desglose.comision}</dd></div>
            <div><dt>{LINEA_FIJA}</dt><dd>US${cita.desglose.fija}</dd></div>
            <div className="linea"><dt>Total</dt><dd>US${cita.desglose.total}</dd></div>
          </>
        )}
      </dl>
      <p>Si necesitas cambiarla o cancelarla, avísanos por WhatsApp.</p>
      <a className="boton" href={`https://wa.me/${numeroCompleto(telefono)}?text=${encodeURIComponent(mensaje)}`}>Escribir por WhatsApp</a>
      <button type="button" className="enlace" onClick={otra}>Reservar otra cita</button>
    </div>
  );
}
