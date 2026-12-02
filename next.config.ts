import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // Cloudflare's image resizing is a paid add-on; the logo is served as it is
  images: { unoptimized: true },
};

export default nextConfig;

// Makes the Cloudflare database available while running `npm run dev`
initOpenNextCloudflareForDev();
