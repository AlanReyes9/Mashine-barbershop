import { responder } from "../../../../lib/citas.ts";
import { desconectar, estadoGoogle } from "../../../../lib/conexion.ts";
import { exigirSesion, redireccionGoogle } from "../../../../lib/sesion.ts";

export const GET = (req: Request) =>
  responder(async () => {
    exigirSesion(req);
    return estadoGoogle(redireccionGoogle(req));
  });

/** Desconecta la cuenta. */
export const POST = (req: Request) =>
  responder(async () => {
    exigirSesion(req);
    await desconectar();
    return { ok: true };
  });
