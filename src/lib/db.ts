import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { SESSION_COOKIE, decrypt, type Space } from "@/lib/session";

// Each account space keeps its own data in its own Postgres schema, with the same tables
// (prisma.config.ts runs the migrations on both). The website account (info@...) works on
// a copy of the studio's data in "website"; everyone else on "public".
export const SPACE_SCHEMAS: Record<Space, string> = { main: "public", website: "website" };

// Reuse the clients across hot reloads in development
const globalForPrisma = globalThis as unknown as { prismaClients?: Partial<Record<Space, PrismaClient>> };
const clients = (globalForPrisma.prismaClients ??= {});

export function clientFor(space: Space): PrismaClient {
  return (clients[space] ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema: SPACE_SCHEMAS[space] }),
  }));
}

// The space of the logged-in user; outside a request (no cookies) it is the main one
const currentSpace = cache(async (): Promise<Space> => {
  let token: string | undefined;
  try {
    token = (await cookies()).get(SESSION_COOKIE)?.value;
  } catch {
    return "main";
  }
  return (await decrypt(token))?.space ?? "main";
});

// Schema name for raw SQL, which Prisma does not qualify: FROM "${schema}"."Order"
export async function currentSchema() {
  return SPACE_SCHEMAS[await currentSpace()];
}

// `db` is used like a normal client. Queries only run when awaited, on the client of the
// logged-in user's space; array transactions rebuild their queries on that client.
const RUN = Symbol("run");
type Run = (client: PrismaClient) => Promise<unknown>;

function deferred(run: Run) {
  let started: Promise<unknown> | undefined;
  const start = () => (started ??= currentSpace().then((space) => run(clientFor(space))));
  return {
    [RUN]: run,
    then: (ok?: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => start().then(ok, fail),
    catch: (fail: (e: unknown) => unknown) => start().catch(fail),
    finally: (done: () => void) => start().finally(done),
  };
}

type AnyFn = (...args: unknown[]) => Promise<unknown>;
const call = (target: unknown, method: string | symbol, args: unknown[]) =>
  (target as Record<string | symbol, AnyFn>)[method](...args);

const models = new Map<string, object>();
function model(name: string) {
  let m = models.get(name);
  if (!m) {
    m = new Proxy({}, { get: (_, method) => (...args: unknown[]) => deferred((c) => call(c[name as keyof PrismaClient], method, args)) });
    models.set(name, m);
  }
  return m;
}

export const db = new Proxy({} as PrismaClient, {
  get(_, prop) {
    if (typeof prop !== "string" || prop === "then") return undefined;
    if (prop === "$transaction") {
      return async (arg: unknown, options?: unknown) => {
        const client = clientFor(await currentSpace());
        const queries = Array.isArray(arg) ? arg.map((q: ReturnType<typeof deferred>) => q[RUN](client)) : arg;
        return call(client, "$transaction", [queries, options]);
      };
    }
    if (prop.startsWith("$")) return (...args: unknown[]) => deferred((c) => call(c, prop, args));
    return model(prop);
  },
});
