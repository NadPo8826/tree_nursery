import { describe, expect, it } from "vitest";
import {
  LEAD_RETENTION_MONTHS,
  anonymizeLead,
  isClosed,
  isLeadStatus,
  LEAD_STATUSES,
  leadKind,
  retentionCutoff,
  withStatus,
} from "@/lib/lead-lifecycle";
import type { Lead } from "@/lib/db/store";

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: "l1",
  createdAt: "2026-01-10T08:00:00.000Z",
  name: "דנה כהן",
  phone: "0501234567",
  email: "dana@example.com",
  message: "גינה בכרמיאל, גישה למנוף",
  interest: "",
  items: [{ itemSlug: "kermes-oak", itemName: "אלון מצוי", qty: 2, unitPrice: 4200 }],
  channel: "form",
  sourcePage: "/visit",
  isPro: false,
  status: "new",
  ...over,
});

describe("leadKind", () => {
  it("sorts a lead into its tab", () => {
    expect(leadKind(lead({ isPro: true, channel: "rfq" }))).toBe("pro");
    expect(leadKind(lead({ channel: "rfq" }))).toBe("quote");
    expect(leadKind(lead({ topic: "quote" }))).toBe("quote");
    expect(leadKind(lead({ topic: "visit" }))).toBe("visit");
    expect(leadKind(lead({ topic: "callback" }))).toBe("callback");
    expect(leadKind(lead({ topic: "question" }))).toBe("question");
    expect(leadKind(lead({ interest: "רוצים לתאם ביקור" }))).toBe("visit"); // legacy form text
    expect(leadKind(lead({ channel: "ai_chat" }))).toBe("other");
  });
});

describe("closing and reopening", () => {
  it("planted and 'not relevant' close a lead and stamp when", () => {
    expect(isClosed("planted")).toBe(true);
    expect(isClosed("irrelevant")).toBe(true);
    expect(isClosed("contacted")).toBe(false);
    const closed = withStatus(lead(), "irrelevant", "2026-03-01T10:00:00.000Z");
    expect(closed).toMatchObject({ status: "irrelevant", closedAt: "2026-03-01T10:00:00.000Z" });
    // moving between closed statuses keeps the original closing date
    expect(withStatus(closed, "planted", "2026-04-01T10:00:00.000Z").closedAt).toBe("2026-03-01T10:00:00.000Z");
    // reopening clears it
    expect(withStatus(closed, "contacted", "2026-04-01T10:00:00.000Z")).not.toHaveProperty("closedAt");
  });
});

describe("retention", () => {
  it("keeps finished leads 24 months", () => {
    expect(LEAD_RETENTION_MONTHS).toBe(24);
    expect(retentionCutoff(new Date("2026-10-02T00:00:00.000Z"))).toBe("2024-10-02T00:00:00.000Z");
  });

  it("erases the person, keeps what the stats need", () => {
    const quoted = lead({
      status: "planted",
      closedAt: "2024-01-01T00:00:00.000Z",
      channel: "ai_chat",
      interest: "דנה מחפשת זית לחצר ברחוב הרצל 5",
      quotesSent: [{ at: "2024-01-02T00:00:00.000Z", body: "שלום דנה, הצעה…", via: "email" }],
    });
    const a = anonymizeLead(quoted, "2026-10-02T03:00:00.000Z");
    expect(a).toMatchObject({
      id: "l1",
      createdAt: quoted.createdAt,
      status: "planted",
      channel: "ai_chat",
      name: "",
      phone: "",
      message: "",
      interest: "", // written in conversation — may hold personal details
      anonymizedAt: "2026-10-02T03:00:00.000Z",
      items: quoted.items,
    });
    expect(a).not.toHaveProperty("email");
    expect(a.quotesSent).toEqual([{ at: "2024-01-02T00:00:00.000Z", body: "", via: "email" }]);
  });

  it("keeps an interest line the server wrote (topic label, quote request)", () => {
    const rfq = anonymizeLead(lead({ channel: "rfq", interest: "בקשת הצעת מחיר ל־2 פריטים" }), "x");
    expect(rfq.interest).toBe("בקשת הצעת מחיר ל־2 פריטים");
    const topic = anonymizeLead(lead({ topic: "visit", interest: "תיאום ביקור במשתלה" }), "x");
    expect(topic.interest).toBe("תיאום ביקור במשתלה");
  });
});

describe("statuses", () => {
  it("lists every status with its Hebrew label, and recognizes only those", () => {
    expect(LEAD_STATUSES.map((s) => [s.key, s.labelHe])).toEqual([
      ["new", "חדש"],
      ["contacted", "נוצר קשר"],
      ["visited", "ביקרו"],
      ["planted", "נטעו"],
      ["irrelevant", "לא רלוונטי"],
    ]);
    expect(isLeadStatus("irrelevant")).toBe(true);
    expect(isLeadStatus("deleted")).toBe(false);
  });
});

describe("retention: what else the person typed", () => {
  it("blanks browser-written item names and the source page's query string", () => {
    const a = anonymizeLead(
      lead({
        status: "planted",
        sourcePage: "/catalog?q=דנה+כהן+כרמיאל",
        items: [
          { itemSlug: "oak", itemName: "אלון של דנה", legacyQty: "3 ליד הבית", legacy: true },
          { itemSlug: "kermes-oak", itemName: "אלון מצוי", qty: 2, unitPrice: 4200 },
        ],
      }),
      "2026-10-02T03:00:00.000Z",
    );
    expect(a.sourcePage).toBe("/catalog");
    expect(a.items).toEqual([
      { itemSlug: "oak", itemName: "", legacy: true },
      { itemSlug: "kermes-oak", itemName: "אלון מצוי", qty: 2, unitPrice: 4200 },
    ]);
  });
});
