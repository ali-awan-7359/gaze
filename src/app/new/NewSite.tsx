"use client";

import { Snippet } from "@/components/Snippet";
import Link from "next/link";
import { useState } from "react";

export function NewSite() {
  const [site, setSite] = useState<{ id: string; secret: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(form: FormData) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ origin: form.get("origin") }) });
      const body = await response.json();
      if (response.ok) setSite(body);
      else setError(body.error);
    } catch {
      setError("Couldn't reach Gaze. Check your connection and try again.");
    }
    setBusy(false);
  }

  if (site) {
    return (
      <div className="stack">
        <h1>Your site is ready</h1>
        <h2 style={{ marginTop: 56, fontSize: 32 }}>1. Keep this link</h2>
        <p className="soft">It&rsquo;s the only way back to your results, and anyone who has it can see them.</p>
        <p style={{ overflowWrap: "anywhere" }}><Link href={`/d/${site.secret}`}>Your private results page</Link></p>
        <h2 style={{ marginTop: 56, fontSize: 32 }}>2. Add this to your page</h2>
        <Snippet id={site.id} />
      </div>
    );
  }
  return (
    <>
      <h1>Add your site</h1>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void add(new FormData(e.currentTarget)); }}>
        <label htmlFor="origin">Web address</label>
        <input id="origin" name="origin" placeholder="example.com" autoCapitalize="none" autoComplete="url" spellCheck={false} required aria-describedby={error ? "error" : undefined} />
        {error && <p id="error" className="error" role="alert">{error}</p>}
        <button className="button" disabled={busy}>{busy ? "Adding" : "Add it"}</button>
      </form>
    </>
  );
}
