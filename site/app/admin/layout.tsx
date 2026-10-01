import Link from "next/link";
import { isAuthenticated } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminToaster } from "@/components/admin/AdminToaster";
import { logoutAction } from "./login/actions";

export const metadata = { title: "ניהול המשתלה" };

function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button className="min-h-11 text-sm text-ink-cream-soft hover:text-ink-cream">יציאה</button>
    </form>
  );
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const authed = await isAuthenticated();

  return (
    <div className="min-h-screen bg-cream">
      <header className="sticky top-0 z-50 flex h-14 items-center gap-2 bg-soil px-1.5 text-ink-cream lg:h-[60px] lg:gap-7 lg:px-7">
        {authed && <AdminNav logout={<LogoutButton />} />}
        <Link href="/admin" className="flex shrink-0 items-center gap-2 lg:order-first">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="hidden h-8 w-auto sm:block" />
          <span className="font-display text-lg">ניהול המשתלה</span>
        </Link>
        <div className="ms-auto flex items-center gap-4">
          {authed && (
            <span className="hidden lg:block">
              <LogoutButton />
            </span>
          )}
          <a href="/" target="_blank" className="flex min-h-11 items-center px-2.5 text-[13px] text-gold-bright hover:underline">
            לאתר ↗
          </a>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-6 lg:py-8">{children}</div>
      <AdminToaster />
    </div>
  );
}
