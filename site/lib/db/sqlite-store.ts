import { MAX_PATHS_PER_DAY, MAX_VISITORS_PER_DAY, type PageviewBatch } from "@/lib/track-paths";
import type { Guide, Project } from "@/lib/types";
import { anonymizeLead, CLOSED_STATUSES, leadKind, withStatus, type LeadKind } from "@/lib/lead-lifecycle";
import { normalizeMedia, normalizeSettings, normalizeTelegramState } from "./defaults";
import { createItemRepo } from "./items";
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

/** Repo with synchronous methods — usable inside db.transaction(). */
export type SyncStore = {
  [K in keyof Repo]: (...args: Parameters<Repo[K]>) => Awaited<ReturnType<Repo[K]>>;
};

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
  const leadInsert = db.prepare("INSERT INTO leads (id, created_at, status, kind, json) VALUES (?, ?, ?, ?, ?)");
  // fixed SQL only: the archive is the closed statuses; a tab is a bound parameter
  const closedList = CLOSED_STATUSES.map((s) => `'${s}'`).join(",");
  const leadPage = (archive: boolean, byKind: boolean) => {
    const where = `status ${archive ? "IN" : "NOT IN"} (${closedList})${byKind ? " AND kind = @kind" : ""}`;
    return {
      rows: db.prepare<Record<string, unknown>, { json: string }>(
        `SELECT json FROM leads WHERE ${where} ORDER BY created_at DESC LIMIT @limit OFFSET @offset`,
      ),
      count: db.prepare<Record<string, unknown>, { n: number }>(`SELECT COUNT(*) AS n FROM leads WHERE ${where}`),
    };
  };
  const leadPages = {
    active: leadPage(false, false),
    activeKind: leadPage(false, true),
    archive: leadPage(true, false),
  };
  const activeByKind = db.prepare<[], { kind: LeadKind; n: number }>(
    `SELECT kind, COUNT(*) AS n FROM leads WHERE status NOT IN (${closedList}) GROUP BY kind`,
  );
  const archiveCount = db.prepare<[], { n: number }>(`SELECT COUNT(*) AS n FROM leads WHERE status IN (${closedList})`);
  const closedRows = db.prepare<[], { id: string; json: string }>(`SELECT id, json FROM leads WHERE status IN (${closedList})`);
  const leadJson = db.prepare("UPDATE leads SET json = ? WHERE id = ?");
  const anonymizeClosed = db.transaction((cutoffIso: string, nowIso: string) => {
    let n = 0;
    for (const row of closedRows.all()) {
      try {
        const lead = JSON.parse(row.json) as Lead;
        if ((lead.closedAt ?? lead.createdAt) >= cutoffIso) continue;
        // already-erased leads are re-checked: a quote added afterwards is erased too
        const next = JSON.stringify(anonymizeLead(lead, lead.anonymizedAt ?? nowIso));
        if (next === row.json) continue;
        leadJson.run(next, row.id);
        n++;
      } catch (e) {
        // one damaged row must not stop the rest (it stays as is and is reported)
        console.error(`retention: lead ${row.id} could not be read — skipped`, e);
      }
    }
    return n;
  });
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

  return {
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
    addLead: (lead) => void leadInsert.run(lead.id, lead.createdAt, lead.status, leadKind(lead), JSON.stringify(lead)),
    setLeadStatus: (id, status) => updateLead(id, (l) => withStatus(l, status, new Date().toISOString())),
    listLeadsPage: ({ view, kind, page, pageSize }) => {
      const q = view === "archive" ? leadPages.archive : kind ? leadPages.activeKind : leadPages.active;
      const size = Number.isFinite(pageSize) ? Math.min(100, Math.max(1, Math.floor(pageSize))) : 30;
      const total = q.count.get({ kind: kind ?? null })!.n;
      const pages = Math.max(1, Math.ceil(total / size));
      // any requested number lands on a real page (past the end → the last one)
      const at = Math.min(pages, Math.max(1, Math.floor(Number.isNaN(page) ? 1 : page)));
      const leads = parse<Lead>(q.rows.all({ kind: kind ?? null, limit: size, offset: (at - 1) * size }));
      return { leads, total, page: at, pages };
    },
    leadCounts: () => {
      const active: Record<LeadKind | "all", number> = { all: 0, quote: 0, visit: 0, callback: 0, question: 0, pro: 0, other: 0 };
      for (const { kind, n } of activeByKind.all()) {
        active[kind] = (active[kind] ?? 0) + n;
        active.all += n;
      }
      return { active, archive: archiveCount.get()!.n };
    },
    anonymizeClosedLeads: (cutoffIso, nowIso) => {
      const n = anonymizeClosed(cutoffIso, nowIso);
      if (n > 0) {
        try {
          db.pragma("wal_checkpoint(TRUNCATE)"); // erased text must not linger in the -wal file
        } catch {
          /* another connection is reading; the next checkpoint will do it */
        }
      }
      return n;
    },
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
