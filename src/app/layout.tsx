import type { Metadata } from "next";
import { Host_Grotesk } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const grotesk = Host_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });

const url = "https://gaze-roan-pi.vercel.app";
const title = "Gaze: webcam eye tracking heatmaps for any website";
const description = "Free, open-source reading heatmaps for any website, from an ordinary webcam. People opt in, and the video never leaves their browser.";
const image = "https://ali-awan.vercel.app/og/gaze.jpg";

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { default: title, template: "%s · Gaze" },
  description,
  applicationName: "Gaze",
  authors: [{ name: "Muhammad Ali Awan", url: "https://ali-awan.vercel.app" }],
  // "./" is each page's own address, so every page is its own canonical.
  alternates: { canonical: "./" },
  openGraph: { type: "website", url: "./", siteName: "Gaze", title, description, images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image] },
  verification: { google: "Rgnl8vuaPsRLuoVqouL7LsAvinMDOU1XSqdTPwzPaVE" },
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Gaze",
  url,
  description,
  image,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  sameAs: "https://github.com/ali-awan-7359/gaze",
  author: { "@type": "Person", name: "Muhammad Ali Awan", url: "https://ali-awan.vercel.app" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={grotesk.variable}>
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <header data-gaze-ignore="">
          <Link className="name" href="/">Gaze</Link>
          <nav>
            <Link href="/try">Try it</Link>
            <Link href="/d/demo">Live results</Link>
            <Link href="/new">Add your site</Link>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer data-gaze-ignore="">
          <span>Built by <a href="https://ali-awan.vercel.app">Muhammad Ali Awan</a></span>
          <a href="https://github.com/ali-awan-7359/gaze">Source on GitHub</a>
        </footer>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      </body>
    </html>
  );
}
