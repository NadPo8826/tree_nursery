import type { Metadata } from "next";
import { Frank_Ruhl_Libre, Heebo } from "next/font/google";
import "./globals.css";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import { PublicOnly } from "@/components/PublicOnly";
import { RequestListProvider } from "@/components/catalog/RequestListProvider";
import { ChatWidget } from "@/components/ChatWidget";
import { AccessibilityWidget } from "@/components/AccessibilityWidget";
import { AnalyticsBeacon } from "@/components/AnalyticsBeacon";
import { repo } from "@/lib/db";
import { getPublicCatalog } from "@/lib/catalog-data";
import { safeJsonLd, siteMetadata } from "@/lib/seo";

const frank = Frank_Ruhl_Libre({
  variable: "--font-frank",
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "700"],
});

const heebo = Heebo({
  variable: "--font-heebo",
  subsets: ["hebrew", "latin"],
});

export const metadata: Metadata = siteMetadata();

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [settings, catalog] = await Promise.all([repo.getSettings(), getPublicCatalog()]);
  const hasDeals = catalog.deals.length > 0;
  // GardenStore schema — sitewide local-business signal for search engines
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "GardenStore",
    name: settings.siteName,
    telephone: settings.phone,
    // deliberately no email here — crawlable JSON-LD is prime spam-harvester
    // territory and the address adds nothing for local SEO
    description: settings.tagline,
    ...(settings.addressHe && {
      address: { "@type": "PostalAddress", streetAddress: settings.addressHe },
    }),
  };
  return (
    <html
      lang="he"
      dir="rtl"
      className={`${frank.variable} ${heebo.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
        <RequestListProvider whatsapp={settings.whatsapp}>
          <PublicOnly>
            <SiteNav hasDeals={hasDeals} />
          </PublicOnly>
          <main className="flex-1">{children}</main>
          <PublicOnly>
            <SiteFooter />
          </PublicOnly>
        </RequestListProvider>
        <PublicOnly>
          <ChatWidget />
          <AnalyticsBeacon />
        </PublicOnly>
        <AccessibilityWidget />
      </body>
    </html>
  );
}
