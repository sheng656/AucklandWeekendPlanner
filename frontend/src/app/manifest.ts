import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Auckland Weekend Planner",
    short_name: "AKL Weekend",
    description: "Plan your weekend in Auckland with curated local events and AI.",
    start_url: "/",
    display: "standalone",
    background_color: "#f0f4f8",
    theme_color: "#0ea5e9",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
