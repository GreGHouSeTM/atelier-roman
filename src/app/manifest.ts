import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Atelier Roman",
    short_name: "Atelier Roman",
    description: "Studio personnel de création littéraire assisté par IA.",
    start_url: "/",
    display: "standalone",
    background_color: "#111312",
    theme_color: "#151816",
    orientation: "any",
    lang: "fr",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
