import { leerCuerpo, responder } from "../../../../lib/citas.ts";
import { guardarSeccion, verAjustes } from "../../../../lib/panel.ts";
import { abrirSesion, exigirSesion, redireccionGoogle } from "../../../../lib/sesion.ts";

export const GET = (req: Request) =>
  responder(async () => {
    await exigirSesion(req);
    return verAjustes(redireccionGoogle(req));
  });

export async function POST(req: Request) {
  let cookie = "";
  const r = await responder(async () => {
    await exigirSesion(req);
    const cuerpo = await leerCuerpo(req);
    const a = await guardarSeccion(cuerpo, redireccionGoogle(req));
    // Cambiar la contraseña cierra todas las sesiones menos esta.
    if ((cuerpo as { seccion: string }).seccion === "clave") cookie = abrirSesion(a);
    return verAjustes(redireccionGoogle(req), a);
  });
  if (cookie) r.headers.set("Set-Cookie", cookie);
  return r;
}
