"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Renders the public site's chrome (header, footer, visitor chat, page-view
 * beacon) everywhere except /admin, which has its own header and must not
 * show the visitor assistant or count as traffic.
 */
export function PublicOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname.startsWith("/admin") ? null : children;
}
