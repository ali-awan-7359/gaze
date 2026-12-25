import { NoDatabase } from "@/lib/db";
import { parseView, siteBySecret, summary } from "@/lib/store";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Dashboard } from "./Dashboard";

export const metadata: Metadata = { title: "Results", robots: { index: false } };

export default async function Page({ params, searchParams }: PageProps<"/d/[secret]">) {
  const { secret } = await params;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") query.set(key, value);
  let loaded;
  try {
    const site = await siteBySecret(secret);
    loaded = site && { site, data: await summary(site.id, parseView(query)) };
  } catch (error) {
    if (!(error instanceof NoDatabase)) throw error;
    console.warn("Set DATABASE_URL to save results");
    return (
      <section className="black band"><div className="wrap stack">
        <h1>Results aren&rsquo;t being saved yet</h1>
        <p className="soft">This copy of Gaze has nowhere to keep them. You can still read the article and see your own heatmap.</p>
        <div className="actions"><Link className="button" href="/try">Try it on yourself</Link></div>
      </div></section>
    );
  }
  if (!loaded) notFound();
  // A new key for each view, so the live connection restarts with the right filters.
  return <Dashboard key={query.toString()} secret={secret} site={loaded.site} initial={loaded.data} query={query.toString()} />;
}
