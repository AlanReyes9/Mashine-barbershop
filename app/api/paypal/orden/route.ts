import { iniciarPago, leerCuerpo, responder } from "../../../../lib/citas.ts";

export const POST = (req: Request) => responder(async () => ({ orden: await iniciarPago(await leerCuerpo(req)) }));
