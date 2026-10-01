import Anthropic from "@anthropic-ai/sdk";
import { runGeminiLoop } from "@/lib/gemini";

/**
 * One tool loop for every AI caller (website chat, Telegram secretary):
 * Claude (streaming or not) or Gemini, the same rounds, the same error
 * handling — and an allowlist: a tool call naming anything outside the
 * caller's own list is answered with an error and never executed (spec §8.10).
 */

export type ToolExecutor = (name: string, input: Record<string, unknown>) => Promise<string>;

export function guardExecutor(tools: Anthropic.Tool[], exec: ToolExecutor): ToolExecutor {
  const allowed = new Set(tools.map((t) => t.name));
  return async (name, input) => {
    if (!allowed.has(name)) {
      console.warn(`tool loop: refused a call to "${name}" (not in this caller's tools)`);
      return JSON.stringify({ error: "tool not allowed" });
    }
    return exec(name, input);
  };
}

export interface StreamCallbacks {
  onDelta?: (text: string) => void;
  /** A tool call follows text already streamed — the caller clears that preamble. */
  onReset?: () => void;
}

export interface ToolLoopOptions {
  provider: "anthropic" | "gemini";
  model: string;
  system: string;
  tools: Anthropic.Tool[];
  history: { role: "user" | "assistant"; content: string }[];
  exec: ToolExecutor;
  maxRounds: number;
  maxTokens: number;
  errorReply: string;
  emptyReply: string;
  refusalReply?: string;
  /** Stream text deltas (website chat); omit for a single reply (Telegram). */
  stream?: StreamCallbacks;
}

let anthropic: Anthropic | undefined;
const client = () => (anthropic ??= new Anthropic());

export async function runToolLoop(o: ToolLoopOptions): Promise<string> {
  const exec = guardExecutor(o.tools, o.exec);
  if (o.provider === "gemini") {
    return runGeminiLoop({
      model: o.model,
      system: o.system,
      tools: o.tools,
      history: o.history,
      execTool: exec,
      callbacks: o.stream,
      maxRounds: o.maxRounds,
      maxOutputTokens: o.maxTokens,
      errorReply: o.errorReply,
    });
  }

  const messages: Anthropic.MessageParam[] = o.history.map((t) => ({ role: t.role, content: t.content }));
  // cache_control on the last tool caches the whole tools + system prefix
  const tools: Anthropic.Tool[] = o.tools.map((t, i) =>
    i === o.tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" as const } } : t,
  );
  const system: Anthropic.TextBlockParam[] = [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }];

  for (let round = 0; round < o.maxRounds; round++) {
    let response: Anthropic.Message;
    if (o.stream) {
      const cb = o.stream;
      const stream = client().messages.stream({ model: o.model, max_tokens: o.maxTokens, system, tools, messages });
      let sawTool = false;
      let sentAny = false;
      stream.on("streamEvent", (event) => {
        if (event.type === "content_block_start" && event.content_block.type === "tool_use" && !sawTool) {
          sawTool = true;
          if (sentAny) cb.onReset?.();
        }
      });
      stream.on("text", (delta) => {
        if (!sawTool) {
          sentAny = true;
          cb.onDelta?.(delta);
        }
      });
      response = await stream.finalMessage();
    } else {
      response = await client().messages.create({ model: o.model, max_tokens: o.maxTokens, system, tools, messages });
    }

    if (response.stop_reason === "refusal" && o.refusalReply) return o.refusalReply;
    if (response.stop_reason !== "tool_use") {
      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return text || o.emptyReply;
    }

    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      try {
        results.push({ type: "tool_result", tool_use_id: block.id, content: await exec(block.name, block.input as Record<string, unknown>) });
      } catch (e) {
        console.error(`tool ${block.name} failed:`, e);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify({ error: "הכלי נכשל זמנית" }), is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return o.errorReply;
}
