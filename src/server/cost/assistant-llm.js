/**
 * Optional wording layer for the cost assistant. Disabled by default.
 * Enable with AI_PROVIDER=anthropic and ANTHROPIC_API_KEY (optionally AI_MODEL).
 *
 * The model only receives the question and the answer already computed from
 * the database (no raw records, no other tenants' data) and is told to reword
 * it without adding facts. Any error or refusal falls back to the built-in text.
 */
const DEFAULT_MODEL = "claude-opus-5-5";

export function aiStatus() {
  const enabled = process.env.AI_PROVIDER === "anthropic" && !!process.env.ANTHROPIC_API_KEY;
  return { enabled, provider: enabled ? "anthropic" : "none", model: enabled ? process.env.AI_MODEL || DEFAULT_MODEL : "built-in" };
}

const SYSTEM = [
  "You reword answers for a company cost dashboard.",
  "Use only the facts in the JSON you are given. Do not add numbers, names, dates, causes or advice that are not in it.",
  "Keep every amount and currency exactly as given. Keep estimates labelled as estimates and never call them savings achieved.",
  "Never suggest firing, ranking or judging employees, and never say something is fraud.",
  "Write two to four plain sentences. No headings, no lists, no markdown.",
].join(" ");

export async function rephraseWithLLM(question, answer) {
  const s = aiStatus();
  if (!s.enabled) return null;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ timeout: 20000, maxRetries: 1 });
    const facts = { text: answer.text, figures: answer.figures, items: answer.items.map((i) => ({ label: i.label, value: i.value })), caveats: answer.caveats };
    const res = await client.beta.messages.create({
      model: s.model,
      max_tokens: 1024,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: `Question: ${question}\n\nAnswer facts (JSON):\n${JSON.stringify(facts)}` }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return text ? text.slice(0, 1500) : null;
  } catch (e) {
    console.error("[assistant] language model unavailable:", e?.status || "", e?.message || e);
    return null;
  }
}
