import type { Metadata } from "next";
import Panel from "./Panel.tsx";
import { esDemo } from "../../lib/calendario.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Panel | The Mashine Barbershop", robots: { index: false, follow: false } };

export default function Admin() {
  return (
    <>
      {esDemo() && (
        <p className="aviso">Sitio de prueba: los días libres, los servicios y las citas se borran solos cada cierto tiempo.</p>
      )}
      <Panel />
    </>
  );
}
