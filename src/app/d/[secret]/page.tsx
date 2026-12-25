import { NoDatabase } from "@/lib/db";
import { parseView, siteBySecret, summary } from "@/lib/store";
import type { Metadata } from "next";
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
    return (
      <section className="black band"><div className="wrap stack">
        <h1>No database yet</h1>
        <p className="soft">This copy of Gaze can&rsquo;t save results until <code>DATABASE_URL</code> is set. The demo still works without it.</p>
      </div></section>
    );
  }
  if (!loaded) notFound();
  // A new key for each view, so the live connection restarts with the right filters.
  return <Dashboard key={query.toString()} secret={secret} site={loaded.site} initial={loaded.data} query={query.toString()} />;
}
