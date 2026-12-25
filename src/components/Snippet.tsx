"use client";

import { useState, useSyncExternalStore } from "react";

const never = () => () => {};

export function Snippet({ id }: { id: string }) {
  const host = useSyncExternalStore(never, () => location.origin, () => "");
  const [copied, setCopied] = useState(false);
  const code = `<script type="module" src="${host}/sdk/gaze.js" data-site="${id}"></script>\n\n<button data-gaze-start>Help us improve this page</button>`;
  return (
    <div>
      <pre tabIndex={0} aria-label="Code to add to your page"><code>{code}</code></pre>
      <button className="quiet" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy the code"}</button>
    </div>
  );
}
