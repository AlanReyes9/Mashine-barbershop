import Reserva from "./Reserva.tsx";
import { modo } from "../lib/conexion.ts";
import { diaSemana, estadoLocal, fechaLocal, fechasReservables } from "../lib/horario.ts";
import { NEGOCIO } from "../lib/negocio.ts";
import { hayPayPal } from "../lib/paypal.ts";
import { catalogo } from "../lib/servicios.ts";

export const dynamic = "force-dynamic";

const HORARIO_TEXTO = [
  { dias: [1, 5], nombre: "Lunes y viernes", horas: "10:00 a. m. a 9:00 p. m." },
  { dias: [2, 3, 4], nombre: "Martes, miércoles y jueves", horas: "6:00 p. m. a 10:00 p. m." },
  { dias: [6, 0], nombre: "Sábados y domingos", horas: "10:00 a. m. a 10:00 p. m." },
];

export default async function Pagina() {
  const ahora = Date.now();
  const local = estadoLocal(ahora);
  const hoy = diaSemana(fechaLocal(ahora));
  // Si Google no responde, la página sale igual y ofrece reservar por WhatsApp.
  const activo = await modo().catch((e) => (console.error(e), "nada" as const));
  const demo = activo === "demo";
  const oferta = activo === "nada" ? undefined : await catalogo().catch((e) => void console.error(e));
  const ejemplo = oferta?.ejemplo ?? false;
  const paypal = demo ? "demo" : hayPayPal(ejemplo) ? process.env.PAYPAL_CLIENT_ID! : null;
  const whatsapp = `https://wa.me/${NEGOCIO.whatsapp}`;

  return (
    <>
      {demo && (
        <p className="aviso">
          Sitio de prueba: las citas y los pagos no son reales
          {ejemplo && ", y los servicios y precios son de ejemplo"}.
        </p>
      )}
      <header className="barra">
        <a href="/" className="marca">The Mashine Barbershop</a>
        <nav>
          <a href="#horario">Horario</a>
          <a href={whatsapp}>WhatsApp</a>
        </nav>
      </header>
      <main>
        <section className="portada">
          <div className="portada-texto">
            <h1>
              <span className="the">The</span>
              <span className="mashine">Mashine</span>
              <span className="barbershop">Barbershop</span>
            </h1>
            <p>Reserva tu corte en un minuto. Paga con tarjeta, con PayPal o cuando llegues.</p>
            <a className="boton" href="#reservar">Reservar cita</a>
          </div>
          <div className={local.abierto ? "poste gira" : "poste"} aria-hidden="true"><div /></div>
        </section>

        <section className="reservar" id="reservar">
          <Reserva
            fechas={fechasReservables(ahora)}
            paypal={paypal}
            servicios={oferta?.servicios ?? []}
            preciosDeEjemplo={ejemplo}
          />
        </section>

        <section className="horario" id="horario">
          <div>
            <h2>Horario</h2>
            <dl>
              {HORARIO_TEXTO.map((h) => (
                <div key={h.nombre} className={h.dias.includes(hoy) ? "hoy" : undefined}>
                  <dt>{h.nombre}</dt>
                  <dd>{h.horas}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2>Contacto</h2>
            <ul>
              <li><a href={whatsapp}>WhatsApp {NEGOCIO.telefono}</a></li>
              <li><a href={`https://www.instagram.com/${NEGOCIO.instagram}/`}>Instagram @{NEGOCIO.instagram}</a></li>
            </ul>
          </div>
        </section>
      </main>
      <footer className="pie">
        <blockquote>
          No temas, porque yo estoy contigo; no te angusties, porque yo soy tu Dios. Te fortaleceré y te ayudaré; te
          sostendré con la diestra de mi justicia.
          <cite>Isaías 41:10</cite>
        </blockquote>
        <a href="/admin">Panel del barbero</a>
      </footer>
    </>
  );
}
