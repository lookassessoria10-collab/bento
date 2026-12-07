import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bento — Gestão de ensaios agrícolas",
    short_name: "Bento",
    description: "Plataforma para gestão de ensaios agrícolas em campo.",
    start_url: "/app",
    display: "standalone",
    background_color: "#F6F7F2",
    theme_color: "#165D3B",
    lang: "pt-BR",
    icons: [
      { src: "/brand/bento-app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/brand/bento-mark.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
