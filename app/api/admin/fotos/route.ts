import { responder } from "../../../../lib/citas.ts";
import { subirFoto, verAjustes } from "../../../../lib/panel.ts";
import { exigirSesion, redireccionGoogle } from "../../../../lib/sesion.ts";

/** El cuerpo es la imagen tal cual. */
export const POST = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    return verAjustes(redireccionGoogle(req), await subirFoto(Buffer.from(await req.arrayBuffer())));
  });
