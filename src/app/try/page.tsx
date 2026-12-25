import type { Metadata } from "next";
import { TryIt } from "./TryIt";

export const metadata: Metadata = { title: "Try it", description: "Read a short article and see your own reading heatmap." };

export default function Page() {
  return <TryIt />;
}
