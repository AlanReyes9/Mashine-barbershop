"use client";

import { useState } from "react";
import { urlFoto } from "../lib/negocio.ts";

/** Fotos de la portada. Cada una entra con un corte diagonal, como las franjas del poste. */
export default function Portada({ fotos }: { fotos: string[] }) {
  const [{ actual, previa }, setFoto] = useState<{ actual: number; previa: number | null }>({ actual: 0, previa: null });
  const [pausa, setPausa] = useState(false);
  const ir = (i: number) => setFoto((f) => (i === f.actual ? f : { actual: i, previa: f.actual }));

  return (
    <>
      <div className="fotos" aria-hidden="true">
        {fotos.map((f, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={f}
            src={urlFoto(f)}
            alt=""
            // Las de fábrica tienen el motivo a la derecha; las subidas se centran.
            style={{ objectPosition: f.includes(".") ? "74% 50%" : "50% 40%" }}
            className={i === actual ? (previa === null ? "actual" : "actual entra") : i === previa ? "previa" : undefined}
            fetchPriority={i === 0 ? "high" : "low"}
          />
        ))}
      </div>
      {fotos.length > 1 && (
        <div className={pausa ? "avance quieto" : "avance"} role="group" aria-label="Fotos de la barbería">
          {fotos.map((f, i) => (
            <button key={f} type="button" aria-label={`Foto ${i + 1} de ${fotos.length}`} aria-current={i === actual} onClick={() => ir(i)}>
              <span>
                {/* Cuando la barra se llena, pasa a la siguiente. Sin animaciones, no avanza sola. */}
                {i === actual && <i key={actual} onAnimationEnd={(e) => e.animationName === "llenar" && ir((i + 1) % fotos.length)} />}
              </span>
            </button>
          ))}
          <button type="button" className="pausa" onClick={() => setPausa(!pausa)} aria-label={pausa ? "Reanudar fotos" : "Pausar fotos"}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d={pausa ? "M4 2l10 6-10 6z" : "M3 2h4v12H3zM9 2h4v12H9z"} />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}
