import { leerCuerpo, responder } from "../../../../lib/citas.ts";
import { entrar, salir } from "../../../../lib/sesion.ts";

export async function POST(req: Request) {
  let cookie = "";
  const r = await responder(async () => {
    const { clave } = ((await leerCuerpo(req)) ?? {}) as { clave?: unknown };
    cookie = await entrar(clave, req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "");
    return { ok: true };
  });
  if (cookie) r.headers.set("Set-Cookie", cookie);
  return r;
}

export const DELETE = () => Response.json({ ok: true }, { headers: { "Set-Cookie": salir() } });
