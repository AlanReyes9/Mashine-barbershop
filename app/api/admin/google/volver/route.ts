import { conectar } from "../../../../../lib/conexion.ts";
import { ErrorCita } from "../../../../../lib/errores.ts";
import { comprobarVuelta, redireccionGoogle, terminarIda } from "../../../../../lib/sesion.ts";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let resultado = "ok";
  try {
    await comprobarVuelta(req, q.get("state") ?? "");
    const codigo = q.get("code");
    if (codigo) await conectar(codigo, redireccionGoogle(req));
    else resultado = q.get("error") === "access_denied" ? "cancelado" : "fallo";
  } catch (e) {
    if (!(e instanceof ErrorCita)) console.error(e);
    resultado = e instanceof ErrorCita ? e.codigo : "fallo";
  }
  // Página intermedia propia: así la siguiente navegación sale de este sitio y
  // el navegador vuelve a enviar la cookie de sesión.
  return new Response(
    `<!doctype html><html lang="es"><meta charset="utf-8"><title>Volviendo al panel</title>` +
      `<meta http-equiv="refresh" content="0;url=/admin?google=${resultado}#google">` +
      `<p><a href="/admin?google=${resultado}#google">Volver al panel</a></p></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": terminarIda(), "Referrer-Policy": "no-referrer" } },
  );
}
