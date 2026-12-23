import { cancelarPago, leerOrden, responder } from "../../../../lib/citas.ts";

export const POST = (req: Request) =>
  responder(async () => {
    await cancelarPago(await leerOrden(req));
    return { ok: true };
  });
