import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import { Providers } from "@/components/Providers";
import { publicPath } from "@/lib/platform";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#161617" },
  ],
};

export const metadata: Metadata = {
  title: { default: "Atelier Roman", template: "%s · Atelier Roman" },
  description: "De l'idée au livre terminé : un atelier d'écriture avec un partenaire éditorial IA.",
  applicationName: "Atelier Roman",
  icons: { icon: publicPath("/icon.svg") },
};

/** Applies the saved theme before the first paint to avoid a flash. */
const themeScript = `try{var t=localStorage.getItem("atelier-roman-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);var l=localStorage.getItem("atelier-roman-locale");if(l)document.documentElement.lang=l}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
