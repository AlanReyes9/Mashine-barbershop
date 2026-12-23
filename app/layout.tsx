import type { Metadata, Viewport } from "next";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "./estilos.css";

const titulo = "The Mashine Barbershop | Reserva tu cita";
const description = "Reserva tu corte en línea en The Mashine Barbershop. Elige servicio, día y hora desde tu celular.";

export const metadata: Metadata = {
  title: titulo,
  description,
  metadataBase: new URL("https://mashine-barbershop.vercel.app"),
  openGraph: { title: titulo, description, images: "/fotos/silla.webp", locale: "es_DO", type: "website" },
};
export const viewport: Viewport = { themeColor: "#17181b", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-DO">
      <body>{children}</body>
    </html>
  );
}
