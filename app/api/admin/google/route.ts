import { responder } from "../../../../lib/citas.ts";
import { desconectar } from "../../../../lib/conexion.ts";
import { exigirSesion } from "../../../../lib/sesion.ts";

/** Desconecta la cuenta. */
export const POST = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    await desconectar();
    return { ok: true };
  });
