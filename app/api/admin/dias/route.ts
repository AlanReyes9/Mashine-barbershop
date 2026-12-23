import { agenda, cambiarDia } from "../../../../lib/agenda.ts";
import { leerCuerpo, responder } from "../../../../lib/citas.ts";
import { exigirSesion } from "../../../../lib/sesion.ts";

export const POST = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    await cambiarDia(await leerCuerpo(req));
    return agenda();
  });
