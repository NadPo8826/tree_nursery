import { requireAdminPage } from "@/lib/admin-guard";
import { AdminHub } from "@/components/admin/AdminHub";

export default async function AssistantHubPage() {
  await requireAdminPage();
  return (
    <AdminHub
      title="עוזר ומזכיר"
      pages={[
        { href: "/admin/ai", label: "העוזר החכם באתר", hint: "מה הוא יודע, ואיך הוא עונה למבקרים" },
        { href: "/admin/telegram", label: "המזכיר בטלגרם", hint: "מנהלים, תזכורות וסיכומים" },
      ]}
    />
  );
}
