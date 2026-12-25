import { getThreadDetail } from "@/lib/store";
import { json, notFound, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const detail = await getThreadDetail(id);
    if (!detail) return notFound("Thread not found");
    return json(detail);
  } catch (error) {
    return serverError(error);
  }
}
