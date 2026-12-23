import type { Metadata } from "next";
import Panel from "./Panel.tsx";
import { modo } from "../../lib/conexion.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Panel | The Mashine Barbershop", robots: { index: false, follow: false } };

export default async function Admin() {
  const demo = (await modo().catch(() => "nada")) === "demo";
  return (
    <>
      {demo && (
        <p className="aviso">Sitio de prueba: los días libres, los servicios y las citas se borran solos cada cierto tiempo. Conecta tu cuenta de Google para empezar de verdad.</p>
      )}
      <Panel />
    </>
  );
}
