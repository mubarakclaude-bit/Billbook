import type { MetadataRoute } from "next";

// Lets the shop owner add CurtainDesk to his phone's home screen and open it full-screen like an app
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CurtainDesk",
    short_name: "CurtainDesk",
    description: "Estimates, bills and accounts for CurtainDesk",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
