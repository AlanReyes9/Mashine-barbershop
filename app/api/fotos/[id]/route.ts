import { leerFoto } from "../../../../lib/almacen.ts";
import { tipoDeFoto } from "../../../../lib/panel.ts";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foto = /^[0-9a-f-]{36}$/.test(id) ? await leerFoto(id) : null;
  const tipo = foto && tipoDeFoto(foto);
  if (!foto || !tipo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(foto), {
    headers: {
      "Content-Type": tipo,
      "X-Content-Type-Options": "nosniff",
      // Cada foto tiene su propio id: nunca cambia.
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}
