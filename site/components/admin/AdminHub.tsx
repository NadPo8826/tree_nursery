import Link from "next/link";

/** A hub page: one card per admin page in the area. */
export function AdminHub({ title, pages }: { title: string; pages: { href: string; label: string; hint: string }[] }) {
  return (
    <div>
      <h1 className="font-display text-[30px]">{title}</h1>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {pages.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              className="flex min-h-[72px] items-center justify-between gap-4 rounded-[16px_16px_40px_16px] border-[1.5px] border-line-sand bg-card px-5 py-4 transition-colors hover:border-clay-deep"
            >
              <span>
                <b className="block text-base">{p.label}</b>
                <span className="text-[13px] text-ink-muted">{p.hint}</span>
              </span>
              <span aria-hidden className="text-xl text-clay-deep">
                ←
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
