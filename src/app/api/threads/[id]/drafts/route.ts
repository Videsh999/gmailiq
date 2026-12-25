import { generateThreadDrafts, listDrafts } from "@/lib/store";
import { json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return json({ drafts: await listDrafts(id) });
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return json({ drafts: await generateThreadDrafts(id) });
  } catch (error) {
    return serverError(error);
  }
}
