import { agenda, eliminarCita } from "../../../../lib/agenda.ts";
import { leerCuerpo, responder } from "../../../../lib/citas.ts";
import { exigirSesion } from "../../../../lib/sesion.ts";

export const DELETE = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    await eliminarCita(await leerCuerpo(req));
    return agenda();
  });
