import { iniciarPago, leerCuerpo, responder } from "../../../../lib/citas.ts";

export const POST = (req: Request) => responder(async () => iniciarPago(await leerCuerpo(req)));
