import type { Metadata, Viewport } from "next";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "./estilos.css";

const titulo = "The Mashine Barbershop | Reserva tu cita";
const description = "Reserva tu corte en línea en The Mashine Barbershop. Paga con tarjeta, con PayPal o en el local.";

export const metadata: Metadata = {
  title: titulo,
  description,
  openGraph: { title: titulo, description, locale: "es_DO", type: "website" },
};
export const viewport: Viewport = { themeColor: "#17181b" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-DO">
      <body>{children}</body>
    </html>
  );
}
