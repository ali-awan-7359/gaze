import type { Metadata } from "next";
import { NewSite } from "./NewSite";

export const metadata: Metadata = { title: "Add your site" };

export default function Page() {
  return <section className="black band" style={{ minHeight: "70svh" }}><div className="wrap"><NewSite /></div></section>;
}
