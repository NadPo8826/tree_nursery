import { beforeEach, describe, expect, it } from "vitest";
import { APPROVAL_TTL_MS, clearPending, stagePending, takePending } from "@/lib/approvals";

const T0 = 1_000_000;

describe("owner approvals", () => {
  beforeEach(() => clearPending());

  it("stages an action with an unguessable single-use id", () => {
    const a = stagePending("42", "update_tree", { tree: "רימון" }, "מחיר ←", T0);
    const b = stagePending("42", "update_tree", { tree: "רימון" }, "מחיר ←", T0);
    expect(a.id).toMatch(/^[0-9a-f]{16}$/);
    expect(a.id).not.toBe(b.id);
    // fits Telegram's 64-byte callback_data with the "ap:" prefix
    expect(`ap:${a.id}`.length).toBeLessThanOrEqual(64);
  });

  it("returns the action once to the same chat, then never again", () => {
    const a = stagePending("42", "create_tree", { name: "x" }, "s", T0);
    const first = takePending(a.id, "42", T0 + 1000);
    expect(first).toEqual({ ok: true, action: a });
    expect(takePending(a.id, "42", T0 + 2000)).toEqual({ ok: false, reason: "missing" });
  });

  it("refuses another chat without consuming the action", () => {
    const a = stagePending("42", "set_tree_photo", {}, "s", T0);
    expect(takePending(a.id, "99", T0)).toEqual({ ok: false, reason: "wrong_chat" });
    expect(takePending(a.id, "42", T0).ok).toBe(true);
  });

  it("expires after the TTL", () => {
    const a = stagePending("42", "send_quote_email", {}, "s", T0);
    expect(takePending(a.id, "42", T0 + APPROVAL_TTL_MS + 1)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(takePending(a.id, "42", T0)).toEqual({ ok: false, reason: "missing" });
  });

  it("rejects malformed ids", () => {
    expect(takePending("", "42", T0)).toEqual({ ok: false, reason: "missing" });
    expect(takePending("../x", "42", T0)).toEqual({ ok: false, reason: "missing" });
  });
});
