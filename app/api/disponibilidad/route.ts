import { disponibilidad, responder } from "../../../lib/citas.ts";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return responder(async () => ({
    horas: await disponibilidad(q.get("servicio") ?? "", q.get("fecha") ?? ""),
  }));
}
