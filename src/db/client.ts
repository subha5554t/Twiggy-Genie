import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof makeDb>;

function makeDb(url: string) {
  // prepare:false keeps us compatible with Neon's pooled (transaction-mode) endpoint.
  const client = postgres(url, {
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => {},
  });
  return drizzle(client, { schema });
}

declare global {
  var __twiggyDb: Database | undefined;
  var __twiggyDbUrl: string | undefined;
}

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** One pool per process (reused across Next.js hot reloads). */
export function getDb(): Database {
  const url = databaseUrl();
  if (!globalThis.__twiggyDb || globalThis.__twiggyDbUrl !== url) {
    globalThis.__twiggyDb = makeDb(url);
    globalThis.__twiggyDbUrl = url;
  }
  return globalThis.__twiggyDb;
}

export type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbExecutor = Database | DbTransaction;
export { schema };
