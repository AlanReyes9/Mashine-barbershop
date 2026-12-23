import { leerCuerpo, responder } from "../../../../lib/citas.ts";
import { guardarServicios } from "../../../../lib/servicios.ts";
import { exigirSesion } from "../../../../lib/sesion.ts";

export const POST = (req: Request) =>
  responder(async () => {
    exigirSesion(req);
    return guardarServicios(await leerCuerpo(req));
  });
