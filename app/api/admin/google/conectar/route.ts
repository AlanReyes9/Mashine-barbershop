import { googleConfigurado, urlPermiso } from "../../../../../lib/conexion.ts";
import { empezarIda, redireccionGoogle } from "../../../../../lib/sesion.ts";

export async function GET(req: Request) {
  const redireccion = redireccionGoogle(req);
  try {
    const { state, cookie } = empezarIda(req);
    if (googleConfigurado())
      return new Response(null, { status: 302, headers: { Location: urlPermiso(redireccion, state), "Set-Cookie": cookie } });
  } catch {
    // Sin sesión: el panel pedirá la contraseña.
  }
  return new Response(null, { status: 302, headers: { Location: "/admin" } });
}
