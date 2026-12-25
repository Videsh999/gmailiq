import { runAutomation, setRuleEnabled } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { job?: string; ruleId?: string; enabled?: boolean };
    if (body.ruleId) {
      await setRuleEnabled(body.ruleId, Boolean(body.enabled));
      return json({ ok: true });
    }
    if (!body.job) return badRequest("job is required");
    return json(await runAutomation(body.job));
  } catch (error) {
    return serverError(error);
  }
}
