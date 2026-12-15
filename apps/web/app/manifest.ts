import type { MetadataRoute } from "next";
import { copy } from "../src/copy";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: copy.title,
    short_name: copy.brand,
    description: copy.description,
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#eef5ff",
    theme_color: "#1f5bd8",
    icons: [
      { src: "/icons/rumo-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/rumo-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
