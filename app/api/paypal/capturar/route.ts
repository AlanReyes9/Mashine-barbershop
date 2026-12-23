import { confirmarPago, leerOrden, responder } from "../../../../lib/citas.ts";

export const POST = (req: Request) => responder(async () => ({ cita: await confirmarPago(await leerOrden(req)) }));
