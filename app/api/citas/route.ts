import { citaDirecta, leerCuerpo, responder } from "../../../lib/citas.ts";

export const POST = (req: Request) => responder(async () => ({ cita: await citaDirecta(await leerCuerpo(req)) }));
