import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      // Other sites load the SDK as a module, which browsers only allow with this header.
      { source: "/sdk/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      // The dashboard link is its own password, so don't leak it in a Referer or a search result.
      { source: "/d/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
};

export default config;
