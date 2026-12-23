import Reserva from "./Reserva.tsx";
import { esDemo, hayCalendario } from "../lib/calendario.ts";
import { diaSemana, estadoLocal, fechaLocal, fechasReservables } from "../lib/horario.ts";
import { NEGOCIO, PRECIOS_CONFIRMADOS } from "../lib/negocio.ts";
import { hayPayPal } from "../lib/paypal.ts";

export const dynamic = "force-dynamic";

const HORARIO_TEXTO = [
  { dias: [1, 5], nombre: "Lunes y viernes", horas: "10:00 a. m. a 9:00 p. m." },
  { dias: [2, 3, 4], nombre: "Martes, miércoles y jueves", horas: "6:00 p. m. a 10:00 p. m." },
  { dias: [6, 0], nombre: "Sábados y domingos", horas: "10:00 a. m. a 10:00 p. m." },
];

export default function Pagina() {
  const ahora = Date.now();
  const local = estadoLocal(ahora);
  const hoy = diaSemana(fechaLocal(ahora));
  const demo = esDemo();
  const paypal = demo ? "demo" : hayPayPal() ? process.env.PAYPAL_CLIENT_ID! : null;

  return (
    <>
      {demo && (
        <p className="aviso">
          Sitio de prueba: las citas y los pagos no son reales
          {!PRECIOS_CONFIRMADOS && ", y los servicios y precios son de ejemplo"}.
        </p>
      )}
      <main className="pared">
        <div className="fachada">
        <header className="rotulo">
          <h1>
            <span className="the">The</span>
            <span className="mashine">Mashine</span>
            <span className="barbershop">Barbershop</span>
          </h1>
          <p className="lema">Elige tu servicio, tu día y tu hora. Tu silla queda reservada al momento.</p>
        </header>

        <section className="info" aria-label="Horario y contacto">
          <h2>{local.texto}</h2>
          <dl>
            {HORARIO_TEXTO.map((h) => (
              <div key={h.nombre} className={h.dias.includes(hoy) ? "hoy" : undefined}>
                <dt>{h.nombre}</dt>
                <dd>{h.horas}</dd>
              </div>
            ))}
          </dl>
          <p className="contacto">
            <a href={`https://wa.me/${NEGOCIO.whatsapp}`}>WhatsApp {NEGOCIO.telefono}</a>
            <a href={`https://www.instagram.com/${NEGOCIO.instagram}/`}>Instagram @{NEGOCIO.instagram}</a>
          </p>
        </section>
        </div>

        <div className={local.abierto ? "poste gira" : "poste"} aria-hidden="true">
          <div />
        </div>

        <Reserva
          fechas={fechasReservables(ahora)}
          paypal={paypal}
          disponible={hayCalendario()}
          preciosDeEjemplo={!PRECIOS_CONFIRMADOS}
        />
      </main>
    </>
  );
}
