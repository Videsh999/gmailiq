import { saveDraft, sendDraft } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { body?: string; subject?: string };
    if (!body.body) return badRequest("body is required");
    return json({ draft: await saveDraft(id, body.body, body.subject) });
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { confirm?: boolean };
    if (!body.confirm) return badRequest("Explicit confirmation is required before sending");
    return json(await sendDraft(id, true));
  } catch (error) {
    return serverError(error);
  }
}
