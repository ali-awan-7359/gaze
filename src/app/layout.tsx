import type { Metadata } from "next";
import { Host_Grotesk } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const grotesk = Host_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });

export const metadata: Metadata = {
  title: { default: "Gaze: see what people actually read", template: "%s · Gaze" },
  description: "Reading heatmaps for any website, from an ordinary webcam. People opt in, and the video never leaves their browser.",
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
      </body>
    </html>
  );
}
