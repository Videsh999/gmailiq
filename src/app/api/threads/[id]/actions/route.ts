import { applyThreadAction } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { action?: string; actionPriority?: string; leadTemperature?: string };
    if (!body.action) return badRequest("action is required");
    const thread = await applyThreadAction(id, body.action, body);
    return json({ thread });
  } catch (error) {
    return serverError(error);
  }
}
