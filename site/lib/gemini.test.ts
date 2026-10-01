import { describe, expect, it } from "vitest";
import { toGeminiSchema } from "@/lib/gemini";

const hasKey = (v: unknown, key: string): boolean =>
  !!v && typeof v === "object" && (key in v || Object.values(v as object).some((x) => hasKey(x, key)));

describe("toGeminiSchema", () => {
  it("strips additionalProperties at every depth, including array items", () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: {
        options: {
          type: "array",
          items: { type: "object", additionalProperties: false, properties: { price: { type: "number" } } },
        },
        either: { anyOf: [{ type: "object", additionalProperties: false, properties: {} }, { type: "string" }] },
      },
    };
    const out = toGeminiSchema(schema);
    expect(hasKey(out, "additionalProperties")).toBe(false);
    expect((out.properties as Record<string, { items: { properties: object } }>).options.items.properties).toEqual({ price: { type: "number" } });
  });
});
