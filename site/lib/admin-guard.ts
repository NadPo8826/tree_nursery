import { redirect } from "next/navigation";
import { isAuthenticated, isConfigured } from "@/lib/auth";

/** Call at the top of every protected /admin page. */
export async function requireAdminPage(): Promise<void> {
  if (!isConfigured()) redirect("/admin/login?setup=1");
  if (!(await isAuthenticated())) redirect("/admin/login");
}

/** First line of every admin server action (actions are public endpoints). */
export async function requireAdmin(): Promise<void> {
  if (!(await isAuthenticated())) redirect("/admin/login");
}
