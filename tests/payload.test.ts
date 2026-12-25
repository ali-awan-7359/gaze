import { describe, expect, it } from "vitest";
import { originAllowed, parseHost, parsePayload } from "../src/lib/payload";

const good = () => ({
  site: "demo",
  path: "/try",
  session: { id: "3f0c1a52-9c0e-4d8e-8a55-0d6c3f1b2a10", source: "webcam", errorPx: 90, vw: 1400, vh: 800 },
  layout: { w: 1400, h: 3000, areas: [{ id: "h1", label: "Title", kind: "heading", x: 0, y: 0, w: 600, h: 80 }] },
  looks: [{ area: "h1", u: 0.5, v: 0.5, ms: 240 }] as Record<string, unknown>[],
});

describe("parsePayload", () => {
  it("accepts what the SDK sends", () => expect(parsePayload(JSON.stringify(good()))).toEqual(good()));

  it.each([
    ["not json", "{"],
    ["null", "null"],
    ["an array", "[]"],
    ["a bad session id", JSON.stringify({ ...good(), session: { ...good().session, id: "x" } })],
    ["a made-up source", JSON.stringify({ ...good(), session: { ...good().session, source: "psychic" } })],
    ["a position off the area", JSON.stringify({ ...good(), looks: [{ area: "h1", u: 1.2, v: 0, ms: 1 }] })],
    ["an hour-long look", JSON.stringify({ ...good(), looks: [{ area: "h1", u: 0, v: 0, ms: 3_600_000 }] })],
    ["too many looks", JSON.stringify({ ...good(), looks: Array(201).fill(good().looks[0]) })],
    ["a full address as the path", JSON.stringify({ ...good(), path: "https://x.com" })],
  ])("refuses %s", (_, raw) => expect(parsePayload(raw)).toBeNull());
});

describe("origins", () => {
  it("reads a host however it's typed", () => {
    expect(parseHost("https://www.example.com/blog?x=1")).toBe("example.com");
    expect(parseHost("example.com")).toBe("example.com");
    expect(parseHost("localhost:3000")).toBe("localhost:3000");
    expect(parseHost("nonsense")).toBeNull();
    expect(parseHost("")).toBeNull();
  });

  it("only lets a site's own pages write to it", () => {
    expect(originAllowed("https://example.com", "example.com", "gaze.dev")).toBe(true);
    expect(originAllowed("https://www.example.com", "example.com", "gaze.dev")).toBe(true);
    expect(originAllowed("https://example.com.evil.net", "example.com", "gaze.dev")).toBe(false);
    expect(originAllowed(null, "example.com", "gaze.dev")).toBe(false);
  });

  it("keeps the demo to this app", () => {
    expect(originAllowed("https://gaze.dev", null, "gaze.dev")).toBe(true);
    expect(originAllowed("https://example.com", null, "gaze.dev")).toBe(false);
  });
});
