import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["192.168.*.*"], // lets other machines on the LAN load the dev server by IP
  cacheComponents: true,
  cacheMaxMemorySize: 200 * 1024 * 1024, // default 50 MB evicts large v2 JSON payloads alongside warmed ERP caches
  partialPrefetching: true,
  experimental: { serverActions: { bodySizeLimit: "8mb" } }, // company file uploads are capped at 7 MB
  async headers() {
    // /v2 embeds its own supplier page in an iframe, so it allows same-origin framing; everything else stays DENY.
    const sameOriginFraming = SECURITY_HEADERS.map((h) => (h.key === "X-Frame-Options" ? { ...h, value: "SAMEORIGIN" } : h));
    return [
      { source: "/((?!v2/).*)", headers: SECURITY_HEADERS },
      { source: "/v2/:path*", headers: sameOriginFraming },
    ];
  },
};

export default nextConfig;
