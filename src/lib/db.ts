import "server-only";
import { SCHEMA } from "./schema";

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export class NoDatabase extends Error {}

async function connect(): Promise<Query> {
  // Some of Vercel's database add-ons use the second name.
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    // Transaction poolers, which serverless hosts use, can't hold prepared statements.
    const sql = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
    await sql.begin(async (tx) => {
      // Two cold starts at once would otherwise race to create the same tables.
      await tx`select pg_advisory_xact_lock(4710293)`;
      await tx.unsafe(SCHEMA);
    });
    return async <T>(text: string, params: unknown[] = []) => [...(await sql.unsafe(text, params as never[]))] as T[];
  }
  // A serverless disk is wiped between requests, so an embedded database there would lose data quietly.
  if (process.env.VERCEL) throw new NoDatabase("DATABASE_URL is not set");
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdir } = await import("node:fs/promises");
  const dir = process.env.GAZE_DATA ?? ".data/pg";
  if (!dir.includes("://")) await mkdir(dir, { recursive: true });
  const db = await PGlite.create(dir);
  await db.exec(SCHEMA);
  return async <T>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;
}

// Survives hot reloads. Two embedded databases on one folder would corrupt it.
const store = globalThis as { gazeDb?: Promise<Query> };

export function db(): Promise<Query> {
  store.gazeDb ??= connect().catch((error) => {
    store.gazeDb = undefined;
    throw error;
  });
  return store.gazeDb;
}
