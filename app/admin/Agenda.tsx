"use client";

import { useState } from "react";
import type { Agenda, CitaPanel } from "../../lib/agenda.ts";
import { fechaLocal, textoDia, textoHora } from "../../lib/horario.ts";
import { api } from "../api.ts";

const PAGO: Record<CitaPanel["estado"], string> = { retenida: "", local: "Paga en el local", cobrando: "Verificar pago en PayPal", pagada: "Pagado" };
const fmt = (fecha: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", ...o }).format(new Date(`${fecha}T12:00:00Z`));
const largo = (f: string) => fmt(f, { weekday: "long", day: "numeric", month: "long" });
const dos = (n: number) => String(n).padStart(2, "0");

type Props = {
  agenda: Agenda;
  alCambiar: (a: Agenda) => void;
  alFallar: (e: unknown) => void;
  limpiar: () => void;
};

export function Dias({ agenda, especiales, alCambiar, alFallar, limpiar }: Props & { especiales: object }) {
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
              data-origen={origen}
              aria-pressed={!!origen}
              aria-label={`${largo(f)}${origen ? ", cerrado" : f in especiales ? ", horario especial" : ""}${porDia.has(f) ? `, ${citasDe(f)}` : ""}`}
              disabled={fuera || origen === "calendario" || origen === "horario" || !!guardando}
              onClick={() => cambiar(f, !origen)}
            >
              {i + 1}
              <small>{guardando === f ? "…" : origen ? (origen === "horario" ? "" : "Cerrado") : porDia.has(f) ? citasDe(f) : !fuera && f in especiales ? "Especial" : ""}</small>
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

export function Citas({ agenda, alCambiar, alFallar, limpiar }: Props) {
  const [elegida, setElegida] = useState("");
  const [borrando, setBorrando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function eliminar(c: CitaPanel) {
    limpiar();
    setBorrando(true);
    try {
      alCambiar(await api<Agenda>("/api/admin/citas", { id: c.id }, "DELETE"));
      setAviso(`Cita de ${c.nombre} eliminada. La hora vuelve a estar libre.`);
      setElegida("");
    } catch (e) {
      alFallar(e);
    } finally {
      setBorrando(false);
    }
  }

  const grupos = new Map<string, CitaPanel[]>();
  for (const c of agenda.citas) {
    const f = fechaLocal(Date.parse(c.inicio));
    grupos.set(f, [...(grupos.get(f) ?? []), c]);
  }
  return (
    <section className="hoja">
      <h2>Próximas citas</h2>
      <p role="status" className="estado">{aviso}</p>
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
                <p className="opciones">
                  <a href={`https://wa.me/${c.telefono}`} aria-label={`Escribir a ${c.nombre} por WhatsApp`}>WhatsApp</a>
                  {elegida !== c.id && (
                    <button type="button" className="enlace" disabled={borrando} aria-label={`Eliminar la cita de ${c.nombre}`}
                      onClick={() => { setAviso(""); setElegida(c.id); }}>
                      Eliminar
                    </button>
                  )}
                </p>
                {elegida === c.id && (
                  <div className="confirmar" role="group" aria-label={`Eliminar la cita de ${c.nombre}`}>
                    <p>
                      La hora quedará libre. {c.nombre} no recibe ningún aviso: escríbele por WhatsApp.
                      {c.estado === "pagada" && " El dinero no se devuelve solo: hazlo desde PayPal."}
                      {c.estado === "cobrando" && " Antes mira en PayPal si el pago llegó, porque puede que haya que devolverlo."}
                    </p>
                    <div className="acciones">
                      <button type="button" className="boton" autoFocus disabled={borrando} onClick={() => eliminar(c)}>
                        {borrando ? "Eliminando…" : "Eliminar cita"}
                      </button>
                      <button type="button" className="enlace" disabled={borrando} onClick={() => setElegida("")}>Conservar</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
