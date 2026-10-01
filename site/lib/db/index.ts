import { cache } from "react";
import type { Repo } from "./store";
import { getDb } from "./connection";
import { createSqliteRepo } from "./sqlite-store";

/**
 * The SQLite-backed repo, created on first use (so importing this module
 * never opens the DB — e.g. during build analysis of pages that don't read
 * data). Read methods are wrapped in React cache() so one request renders
 * with one read per getter; mutations stay uncached.
 */
let impl: Repo | undefined;
const real = (): Repo => (impl ??= createSqliteRepo(getDb()));

const cachedReads = {
  getTrees: cache(() => real().getTrees()),
  getTree: cache((slug: string) => real().getTree(slug)),
  getItems: cache(() => real().getItems()),
  getItem: cache((slug: string) => real().getItem(slug)),
  getCategories: cache(() => real().getCategories()),
  getLeads: cache(() => real().getLeads()),
  getSettings: cache(() => real().getSettings()),
  getGuides: cache(() => real().getGuides()),
  getProjects: cache(() => real().getProjects()),
  getMedia: cache(() => real().getMedia()),
  getReminders: cache(() => real().getReminders()),
  getAiFeedback: cache(() => real().getAiFeedback()),
  getClients: cache(() => real().getClients()),
  getQuotes: cache(() => real().getQuotes()),
} satisfies Partial<Repo>;

export const repo: Repo = new Proxy({} as Repo, {
  get(_target, prop: string) {
    if (prop in cachedReads) return cachedReads[prop as keyof typeof cachedReads];
    return (...args: unknown[]) => (real()[prop as keyof Repo] as (...a: unknown[]) => unknown)(...args);
  },
});
export type {
  AiFeedback,
  ClientEntry,
  ConvoTurn,
  Lead,
  LeadStatus,
  Quote,
  Reminder,
  Settings,
} from "./store";
export type { LeadItem } from "@/lib/types";
