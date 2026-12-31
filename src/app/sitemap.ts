import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/try", "/new"].map((path) => ({ url: `https://gaze-roan-pi.vercel.app${path}` }));
}
