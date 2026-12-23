import type { Metadata } from "next";
import Panel from "./Panel.tsx";

export const metadata: Metadata = { title: "Panel | The Mashine Barbershop", robots: { index: false, follow: false } };

export default function Admin() {
  return <Panel />;
}
