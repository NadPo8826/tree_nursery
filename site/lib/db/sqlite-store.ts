import { israelToday } from "@/lib/catalog";
import { cleanText, toCategorySlug } from "@/lib/catalog-validate";
import { MAX_PATHS_PER_DAY, MAX_VISITORS_PER_DAY, type PageviewBatch } from "@/lib/track-paths";
import type { Guide, Project, Tree } from "@/lib/types";
import { normalizeMedia, normalizeSettings, normalizeTelegramState } from "./defaults";
import { createItemRepo, type ItemRepo } from "./items";
import type { Db } from "./sqlite";
import type {
  Analytics,
  ClientEntry,
  ConvoTurn,
  Lead,
  Quote,
  Reminder,
  Repo,
  Settings,
  SiteMedia,
  TelegramLogEntry,
  TelegramState,
} from "./store";
import { itemFromTree, treeFromItem } from "./tree-adapter";

/** Repo with synchronous methods — usable inside db.transaction(). */
export type SyncStore = {
  [K in keyof Repo]: (...args: Parameters<Repo[K]>) => Awaited<ReturnType<Repo[K]>>;
};

/** Category slug for a legacy display name, created (kind tree) on first use. */
export function ensureCategoryForName(items: ItemRepo, name: string): string {
  const clean = cleanText(name) || "ללא קטגוריה";
  const categories = items.listCategories();
  const found = categories.find((c) => c.nameHe === clean);
  if (found) return found.slug;
  const base = toCategorySlug(clean);
  let slug = base;
  // the "-n" suffix must keep the slug within the 50-character limit
  for (let n = 2; items.getCategory(slug); n++) {
    const suffix = `-${n}`;
    slug = `${base.slice(0, 50 - suffix.length).replace(/-$/, "")}${suffix}`;
  }
  const sort = Math.max(0, ...categories.map((c) => c.sort)) + 1;
  items.upsertCategory({ slug, nameHe: clean, kind: "tree", introHe: "", sort });
  return slug;
}

const parse = <T>(rows: { json: string }[]): T[] => rows.map((r) => JSON.parse(r.json) as T);

export function createSyncStore(db: Db): SyncStore {
  const items = createItemRepo(db);

  const getDoc = db.prepare<[string], { json: string }>("SELECT json FROM docs WHERE key = ?");
  const putDoc = db.prepare(
    "INSERT INTO docs (key, json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json",
  );
  const doc = <T>(key: string): T | undefined => {
    const row = getDoc.get(key);
    return row ? (JSON.parse(row.json) as T) : undefined;
  };

  const leadsAll = db.prepare<[], { json: string }>("SELECT json FROM leads ORDER BY created_at DESC");
  const leadOne = db.prepare<[string], { json: string }>("SELECT json FROM leads WHERE id = ?");
  const leadInsert = db.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)");
  const leadUpdate = db.prepare("UPDATE leads SET status = ?, json = ? WHERE id = ?");
  const leadDelete = db.prepare("DELETE FROM leads WHERE id = ?");
  const updateLead = db.transaction((id: string, change: (l: Lead) => Lead) => {
    const row = leadOne.get(id);
    if (!row) return;
    const next = change(JSON.parse(row.json) as Lead);
    leadUpdate.run(next.status, JSON.stringify(next), id);
  });

  const remindersAll = db.prepare<[], { json: string }>("SELECT json FROM reminders ORDER BY due_at");
  const reminderInsert = db.prepare("INSERT INTO reminders (id, due_at, done, json) VALUES (?, ?, ?, ?)");
  const reminderOne = db.prepare<[string], { json: string }>("SELECT json FROM reminders WHERE id = ?");
  const reminderDone = db.prepare("UPDATE reminders SET done = 1, json = ? WHERE id = ?");
  const markDone = db.transaction((ids: string[]) => {
    for (const id of ids) {
      const row = reminderOne.get(id);
      if (row) reminderDone.run(JSON.stringify({ ...(JSON.parse(row.json) as Reminder), done: true }), id);
    }
  });

  // ordered JSON lists — one prepared set per table (table names are fixed literals)
  const sortedList = (table: "guides" | "projects") => {
    const all = db.prepare<[], { json: string }>(`SELECT json FROM ${table} ORDER BY sort`);
    const one = db.prepare<[string], { sort: number }>(`SELECT sort FROM ${table} WHERE slug = ?`);
    const next = db.prepare<[], { n: number }>(`SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM ${table}`);
    const upsert = db.prepare(
      `INSERT INTO ${table} (slug, sort, json) VALUES (?, ?, ?) ON CONFLICT(slug) DO UPDATE SET json = excluded.json`,
    );
    const remove = db.prepare(`DELETE FROM ${table} WHERE slug = ?`);
    return {
      list: <T>() => parse<T>(all.all()),
      upsert: db.transaction((slug: string, value: unknown) => {
        const sort = one.get(slug)?.sort ?? next.get()!.n;
        upsert.run(slug, sort, JSON.stringify(value));
      }),
      remove: (slug: string) => void remove.run(slug),
    };
  };
  const replaceList = (table: "clients" | "testimonials") => {
    const all = db.prepare<[], { json: string }>(`SELECT json FROM ${table} ORDER BY sort`);
    const clear = db.prepare(`DELETE FROM ${table}`);
    const insert = db.prepare(`INSERT INTO ${table} (id, sort, json) VALUES (?, ?, ?)`);
    return {
      list: <T>() => parse<T>(all.all()),
      replace: db.transaction((values: { id: string }[]) => {
        clear.run();
        values.forEach((v, i) => insert.run(v.id, i, JSON.stringify(v)));
      }),
    };
  };
  const guides = sortedList("guides");
  const projects = sortedList("projects");
  const clients = replaceList("clients");
  const testimonials = replaceList("testimonials");

  const feedbackAll = db.prepare<[], { key: string; up: number; down: number }>(
    "SELECT key, up, down FROM ai_feedback",
  );
  const voteUp = db.prepare(
    "INSERT INTO ai_feedback (key, up, down) VALUES (?, 1, 0) ON CONFLICT(key) DO UPDATE SET up = up + 1",
  );
  const voteDown = db.prepare(
    "INSERT INTO ai_feedback (key, up, down) VALUES (?, 0, 1) ON CONFLICT(key) DO UPDATE SET down = down + 1",
  );

  const logAll = db.prepare<[], { json: string }>("SELECT json FROM telegram_log ORDER BY id");
  const logInsert = db.prepare("INSERT INTO telegram_log (json) VALUES (?)");
  const logTrim = db.prepare("DELETE FROM telegram_log WHERE id <= (SELECT MAX(id) FROM telegram_log) - 300");
  const appendLog = db.transaction((entry: TelegramLogEntry) => {
    logInsert.run(JSON.stringify(entry));
    logTrim.run();
  });
  const convoOne = db.prepare<[string], { json: string }>("SELECT json FROM telegram_convos WHERE chat_id = ?");
  const convoUpsert = db.prepare(
    "INSERT INTO telegram_convos (chat_id, json) VALUES (?, ?) ON CONFLICT(chat_id) DO UPDATE SET json = excluded.json",
  );

  const pathCount = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM analytics_paths WHERE day = ?");
  const bumpPath = db.prepare("UPDATE analytics_paths SET count = count + ? WHERE day = ? AND path = ?");
  const addPath = db.prepare("INSERT INTO analytics_paths (day, path, count) VALUES (?, ?, ?)");
  const visitorCount = db.prepare<[string], { n: number }>(
    "SELECT COUNT(*) AS n FROM analytics_visitors WHERE day = ?",
  );
  const addVisitor = db.prepare("INSERT OR IGNORE INTO analytics_visitors (day, hash) VALUES (?, ?)");
  const keptDays = "SELECT day FROM (SELECT DISTINCT day FROM analytics_paths ORDER BY day DESC LIMIT 90)";
  const prunePaths = db.prepare(`DELETE FROM analytics_paths WHERE day NOT IN (${keptDays})`);
  const pruneVisitors = db.prepare(`DELETE FROM analytics_visitors WHERE day NOT IN (${keptDays})`);
  const allPaths = db.prepare<[], { day: string; path: string; count: number }>(
    "SELECT day, path, count FROM analytics_paths",
  );
  const allVisitors = db.prepare<[], { day: string; hash: string }>("SELECT day, hash FROM analytics_visitors");
  const track = db.transaction((batch: PageviewBatch) => {
    let paths = pathCount.get(batch.day)!.n;
    for (const [path, count] of Object.entries(batch.paths)) {
      if (bumpPath.run(count, batch.day, path).changes > 0) continue;
      if (paths >= MAX_PATHS_PER_DAY) continue;
      addPath.run(batch.day, path, count);
      paths++;
    }
    let visitors = visitorCount.get(batch.day)!.n;
    for (const hash of batch.visitors) {
      if (visitors >= MAX_VISITORS_PER_DAY) break;
      visitors += addVisitor.run(batch.day, hash).changes;
    }
    prunePaths.run();
    pruneVisitors.run();
  });

  const saveTree = db.transaction((tree: Tree) => {
    const existing = items.getItem(tree.slug);
    const categorySlug = ensureCategoryForName(items, tree.categoryHe);
    const next = itemFromTree(tree, existing, categorySlug, items.listItems().length);
    if (existing) items.updateItem({ ...next, rev: existing.rev });
    else items.insertItem(next);
  });
  const categoryNames = () => new Map(items.listCategories().map((c) => [c.slug, c.nameHe]));

  return {
    getTrees() {
      const names = categoryNames();
      const today = israelToday();
      return items.listItems().map((i) => treeFromItem(i, names.get(i.categorySlug) ?? "", today));
    },
    getTree(slug) {
      const item = items.getItem(slug);
      return item ? treeFromItem(item, items.getCategory(item.categorySlug)?.nameHe ?? "", israelToday()) : undefined;
    },
    upsertTree: (tree) => saveTree(tree),
    deleteTree: (slug) => items.deleteItem(slug),

    getItems: () => items.listItems(),
    getItem: (slug) => items.getItem(slug),
    getCategories: () => items.listCategories(),
    insertItem: (item) => items.insertItem(item),
    updateItem: (item) => items.updateItem(item),
    setItemStar: (slug, starred) => items.setStar(slug, starred),
    setItemAvailability: (slug, availability) => items.setAvailability(slug, availability),
    setItemPromo: (slug, promo) => items.setPromo(slug, promo),
    deleteItem: (slug) => items.deleteItem(slug),
    upsertCategory: (category) => items.upsertCategory(category),
    deleteCategory: (slug) => items.deleteCategory(slug),
    reorderCategories: (slugs) => items.reorderCategories(slugs),
    renameCategory: (from, to) => items.renameCategory(from, to),
    updateCategory: (from, category) => items.updateCategory(from, category),

    getLeads: () => parse<Lead>(leadsAll.all()),
    addLead: (lead) => void leadInsert.run(lead.id, lead.createdAt, lead.status, JSON.stringify(lead)),
    setLeadStatus: (id, status) => updateLead(id, (l) => ({ ...l, status })),
    appendLeadQuote: (id, quote) =>
      updateLead(id, (l) => ({ ...l, quotesSent: [...(l.quotesSent ?? []), quote] })),
    deleteLead: (id) => void leadDelete.run(id),

    getSettings: () => normalizeSettings(doc<Partial<Settings>>("settings")),
    saveSettings: (settings) => void putDoc.run("settings", JSON.stringify(settings)),

    getGuides: () => guides.list<Guide>(),
    upsertGuide: (guide) => guides.upsert(guide.slug, guide),
    deleteGuide: (slug) => guides.remove(slug),
    getProjects: () => projects.list<Project>(),
    upsertProject: (project) => projects.upsert(project.slug, project),
    deleteProject: (slug) => projects.remove(slug),

    getMedia: () => normalizeMedia(doc<Partial<SiteMedia>>("media")),
    saveMedia: (media) => void putDoc.run("media", JSON.stringify(media)),

    getReminders: () => parse<Reminder>(remindersAll.all()),
    addReminder: (r) => void reminderInsert.run(r.id, r.dueAt, r.done ? 1 : 0, JSON.stringify(r)),
    markRemindersDone: (ids) => markDone(ids),

    getAiFeedback: () =>
      Object.fromEntries(feedbackAll.all().map((r) => [r.key, { up: r.up, down: r.down }])),
    addAiFeedbackVote: (key, vote) => void (vote === "up" ? voteUp : voteDown).run(key),

    getClients: () => clients.list<ClientEntry>(),
    saveClients: (list) => clients.replace(list),
    getQuotes: () => testimonials.list<Quote>(),
    saveQuotes: (list) => testimonials.replace(list),

    getTelegramState: () => normalizeTelegramState(doc<Partial<TelegramState>>("telegram_state")),
    saveTelegramState: (state) => void putDoc.run("telegram_state", JSON.stringify(state)),
    getTelegramLog: () => parse<TelegramLogEntry>(logAll.all()),
    appendTelegramLog: (entry) => appendLog(entry),

    trackPageviews: (batch) => track(batch),
    getAnalytics() {
      const out: Analytics = {};
      for (const r of allPaths.all()) (out[r.day] ??= { paths: {}, visitors: [] }).paths[r.path] = r.count;
      for (const r of allVisitors.all()) (out[r.day] ??= { paths: {}, visitors: [] }).visitors.push(r.hash);
      return out;
    },

    getTelegramConvo(chatId) {
      const row = convoOne.get(chatId);
      return row ? (JSON.parse(row.json) as ConvoTurn[]) : [];
    },
    saveTelegramConvo: (chatId, turns) =>
      void convoUpsert.run(chatId, JSON.stringify(turns.slice(-30))),
  };
}

/** The async Repo the app uses — same methods, wrapped. */
export function createSqliteRepo(db: Db): Repo {
  const sync = createSyncStore(db);
  return Object.fromEntries(
    Object.entries(sync).map(([name, fn]) => [
      name,
      async (...args: unknown[]) => (fn as (...a: unknown[]) => unknown)(...args),
    ]),
  ) as unknown as Repo;
}
