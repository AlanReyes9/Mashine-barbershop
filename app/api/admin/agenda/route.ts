import { agenda } from "../../../../lib/agenda.ts";
import { responder } from "../../../../lib/citas.ts";
import { exigirSesion } from "../../../../lib/sesion.ts";

export const GET = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    return agenda();
  });
