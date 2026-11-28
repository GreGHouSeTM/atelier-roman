import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Atelier Roman",
    short_name: "Atelier Roman",
    description: "De l'idée au livre terminé : un atelier d'écriture avec un partenaire éditorial IA.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f5f7",
    theme_color: "#0b6e59",
    orientation: "any",
    lang: "fr",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
