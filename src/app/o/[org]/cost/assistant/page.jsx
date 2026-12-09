import { pageCtx } from "@/lib/page";
import { Alert } from "@/components/ui/misc";
import { AssistantChat } from "@/components/platform/forms";
import { EXAMPLE_QUESTIONS } from "@/lib/cost/assistant-intents";
import { aiStatus } from "@/server/cost/assistant-llm";

export default async function AssistantPage({ params }) {
  const ctx = await pageCtx(params);
  const ai = aiStatus();
  return (
    <div className="max-w-4xl space-y-4">
      <Alert tone="blue" title="How the assistant works">
        It answers from your cost records only, within what you are allowed to see, and links to the records it used. If a question does not match something it can look up, it says so instead of guessing. It cannot approve, pay, cancel or change anything, and it does not rank or judge employees.
        {" "}{ai.enabled ? `Answers are reworded by ${ai.model}; figures and links still come from the database.` : "No external AI service is used."}
      </Alert>
      <AssistantChat orgSlug={ctx.org.slug} currency={ctx.org.baseCurrency} examples={EXAMPLE_QUESTIONS.slice(0, 6)} />
    </div>
  );
}
