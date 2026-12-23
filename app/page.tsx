import Portada from "./Portada.tsx";
import Reserva from "./Reserva.tsx";
import { ajustes } from "../lib/ajustes.ts";
import { pagoEnLinea } from "../lib/citas.ts";
import { conectado } from "../lib/conexion.ts";
import { diaSemana, estadoLocal, fechaLocal, fechasReservables, horasDe, instante, resumenHorario, textoDia } from "../lib/horario.ts";
import { INICIAL, numeroCompleto } from "../lib/negocio.ts";

export const dynamic = "force-dynamic";

export default async function Pagina() {
  const ahora = Date.now();
  // Si los ajustes no cargan, la página sale igual y ofrece reservar por WhatsApp.
  const a = await ajustes().catch((e) => (console.error(e), INICIAL));
  const { contacto, textos, horario } = a;
  const local = estadoLocal(a, ahora);
  const hoy = fechaLocal(ahora);
  const fechas = fechasReservables(a.reglas.diasVisibles, ahora);
  const especiales = fechas.filter((f) => a.especiales[f]);
  const whatsapp = `https://wa.me/${numeroCompleto(contacto.telefono)}`;

  return (
    <>
      <header className="barra fija">
        <a href="/" className="marca">The Mashine Barbershop</a>
        <nav>
          <a href="#horario">Horario</a>
          <a href="#reservar" className="boton chico">Reservar</a>
        </nav>
      </header>
      <main>
        <section className="portada">
          <Portada fotos={a.fotos} />
          <div className="portada-texto">
            <h1>
              <span className="the">The</span> <span className="mashine">Mashine</span>{" "}
              <span className="barbershop">Barbershop</span>
            </h1>
            <p>{textos.lema}</p>
            <div className="portada-accion">
              <a className="boton" href="#reservar">Reservar cita</a>
              <p className={local.abierto ? "local abierto" : "local"}>{local.texto}</p>
            </div>
          </div>
        </section>
        <div className="franja" aria-hidden="true" />

        <section className="reservar" id="reservar">
          <Reserva
            fechas={fechas}
            paypal={pagoEnLinea(a)}
            servicios={a.servicios}
            abierta={conectado(a) && a.servicios.length > 0}
            telefono={contacto.telefono}
          />
        </section>

        <section className="horario" id="horario">
          <div className="aparece">
            <h2>Horario</h2>
            <dl>
              {resumenHorario(horario).map((h) => (
                <div key={h.nombre} className={h.dias.includes(diaSemana(hoy)) && !a.especiales[hoy] ? "hoy" : undefined}>
                  <dt>{h.nombre}</dt>
                  <dd>{h.horas}</dd>
                </div>
              ))}
            </dl>
            {especiales.length > 0 && (
              <>
                <h3>Horario especial</h3>
                <dl>
                  {especiales.map((f) => (
                    <div key={f} className={f === hoy ? "hoy" : undefined}>
                      <dt>{textoDia(new Date(instante(f)).toISOString())}</dt>
                      <dd>{horasDe(a.especiales[f])}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </div>
          <div className="aparece">
            <h2>Contacto</h2>
            <ul>
              <li><a href={whatsapp}>WhatsApp {contacto.telefono}</a></li>
              {contacto.instagram && (
                <li><a href={`https://www.instagram.com/${contacto.instagram}/`}>Instagram @{contacto.instagram}</a></li>
              )}
              {contacto.direccion && (
                <li>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contacto.direccion)}`}>
                    {contacto.direccion}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </section>
      </main>
      <footer className="pie">
        {textos.versiculo && (
          <blockquote className="aparece">
            {textos.versiculo}
            {textos.cita && <cite>{textos.cita}</cite>}
          </blockquote>
        )}
        <a href="/admin">Panel del barbero</a>
      </footer>
    </>
  );
}
