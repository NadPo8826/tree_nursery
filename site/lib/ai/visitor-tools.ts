import type Anthropic from "@anthropic-ai/sdk";
import {
  DEFAULT_TOOL_NURSERY_INFO,
  DEFAULT_TOOL_SAVE_LEAD,
  DEFAULT_TOOL_SEARCH_TREES,
  effectivePrompt,
} from "@/lib/ai-prompts";
import type { Settings } from "@/lib/db/store";

/**
 * The website chat's tools — read-only catalog search, nursery info, and
 * the insert-only save_lead. Nothing here can change the catalog, so a
 * prompt-injected conversation has no write surface. Descriptions are
 * admin-editable (/admin/ai); input schemas deliberately are not.
 */
export function buildVisitorTools(settings: Settings): Anthropic.Tool[] {
  const p = settings.aiPrompts;
  return [
    {
      name: "search_catalog",
      description: effectivePrompt(p.toolSearchTrees, DEFAULT_TOOL_SEARCH_TREES),
      input_schema: {
        type: "object",
        properties: {
          query: { type: "string", description: "מילות חיפוש — שם עץ או מוצר, למשל 'זית' או 'טפטוף'. ריק = כל הקטלוג" },
          kind: { type: "string", enum: ["tree", "product"], description: "עצים או מוצרים (השקיה, מצעים) — רשות" },
          max_height_m: { type: "number", description: "גובה מקסימלי במטרים (לגינות קטנות) — רשות" },
        },
        additionalProperties: false,
      },
    },
    {
      name: "get_nursery_info",
      description: effectivePrompt(p.toolNurseryInfo, DEFAULT_TOOL_NURSERY_INFO),
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "save_lead",
      description: effectivePrompt(p.toolSaveLead, DEFAULT_TOOL_SAVE_LEAD),
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string", description: "שם האורח" },
          phone: { type: "string", description: "מספר טלפון" },
          email: { type: "string", description: "כתובת מייל, אם האורח מסר (רשות — אל תתעכב עליה)" },
          interest: { type: "string", description: "במה האורח מתעניין, במשפט אחד" },
          summary: { type: "string", description: "סיכום קצר של השיחה עבור צוות המשתלה" },
        },
        required: ["name", "phone", "interest"],
        additionalProperties: false,
      },
    },
  ];
}
