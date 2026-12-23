import { diasCerrados } from "../../../lib/agenda.ts";
import { responder } from "../../../lib/citas.ts";

export const dynamic = "force-dynamic";
export const GET = () => responder(async () => ({ cerrados: await diasCerrados() }));
