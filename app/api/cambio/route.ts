import { pesosPorDolar } from "../../../lib/cambio.ts";
import { responder } from "../../../lib/citas.ts";

export const dynamic = "force-dynamic";
export const GET = () => responder(async () => ({ pesos: await pesosPorDolar() }));
