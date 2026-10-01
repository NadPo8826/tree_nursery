import { requireAdminPage } from "@/lib/admin-guard";
import { AdminHub } from "@/components/admin/AdminHub";

export default async function ContentHubPage() {
  await requireAdminPage();
  return (
    <AdminHub
      title="תוכן ומדיה"
      pages={[
        { href: "/admin/media", label: "מדיה", hint: "תמונות וסרטונים בדף הבית ובעונות" },
        { href: "/admin/quotes", label: "המלצות ולקוחות", hint: "מה הלקוחות אומרים, לוגואים" },
        { href: "/admin/guides", label: "מדריכים", hint: "כתבות טיפול ונטיעה" },
        { href: "/admin/projects", label: "פרויקטים", hint: "המפה והסיפורים מהשטח" },
      ]}
    />
  );
}
