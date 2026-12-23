import { ajustes } from "../../../../../lib/ajustes.ts";
import { urlPermiso } from "../../../../../lib/conexion.ts";
import { empezarIda, redireccionGoogle } from "../../../../../lib/sesion.ts";

export async function GET(req: Request) {
  try {
    const { state, cookie } = await empezarIda(req);
    const { google } = await ajustes(true);
    if (google)
      return new Response(null, {
        status: 302,
        headers: { Location: urlPermiso(google.clientId, redireccionGoogle(req), state), "Set-Cookie": cookie },
      });
  } catch (e) {
    // Sin sesión: el panel pedirá la contraseña.
    console.error(e);
  }
  return new Response(null, { status: 302, headers: { Location: "/admin#google" } });
}
