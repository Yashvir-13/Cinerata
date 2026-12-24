import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allows isolated verification builds without colliding with a running `next dev` server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
};

export default nextConfig;
