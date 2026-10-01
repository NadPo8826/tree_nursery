## Catalog

Design and rules: [`docs/superpowers/specs/2026-10-01-catalog-v2-design.md`](../docs/superpowers/specs/2026-10-01-catalog-v2-design.md).

- **Items** are trees or products (`lib/types.ts` → `CatalogItem`). Each item belongs to one category, has one or more sizes with a price (or "no price yet"), an optional promo (% off, optional end date — it disappears by itself after that date), and a ★ "בחירת המשתלה" flag. Availability is במלאי / אזל / מוסתר. "עץ יחיד (כמות 1)" marks one specific tree: quantity 1, its own tag number and specs.
- **Public site:** `/catalog` (deals band, a shelf per category, search, quick filters `?f=star`, `?f=sale` or `?f=star,sale`), `/catalog/<category>`, `/tree/<slug>` and `/product/<slug>`. Visitors collect a "רשימת הצעת מחיר" and send it as one request; the server resolves names, sizes and prices from the database. The homepage shows "מבצעים חמים" (★ items + promos).
- **Owner:** `/admin/catalog` — items (★ / stock toggles, "דורש תשומת לב"), the item editor, categories (order = shelf order, intro text), promos.
- **Telegram:** the secretary searches the catalog, answers "מה במבצע?", and changes prices, availability, promos, stars, photos and new items — every change arrives as a preview with ✅ / ✖ and happens only on ✅.
- **Website chat:** answers from the public catalog only (`search_catalog`); it cannot change the catalog (its only write is saving a visitor's contact as a lead).
- Pages, JSON-LD and the sitemap get only `PublicItem` (`lib/public-catalog.ts`): hidden items and switched-off prices never leave the server. **AI notes are not private** — the website chat passes them to visitors as care notes (the admin editor says so too).

## Data, backups and restore

- All data lives in `DATA_DIR` (default `site/.data`): `nursery.db` (SQLite), `uploads/`, `backups/`.
- First run after upgrading from the JSON store: `npm run db:migrate` (`npm run dev:all` runs it for you). It is a no-op once `nursery.db` exists; the old `db.json` is moved to `backups/`.
- A checked backup `backups/nursery-YYYY-MM-DD.db` is written nightly by the cron job; the newest 14 backups are kept.
- **Restore:** stop the app → copy the chosen `backups/nursery-YYYY-MM-DD.db` over `nursery.db` (delete `nursery.db-wal` and `nursery.db-shm` if present) → start the app.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
