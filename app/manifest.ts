import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "One Transind",
    short_name: "One Transind",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#5b7cff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
