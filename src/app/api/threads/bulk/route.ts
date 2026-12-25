import { bulkDeleteSpam } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { action?: string };
    if (body.action !== "delete_spam") return badRequest("Unsupported bulk action");
    const deleted = await bulkDeleteSpam();
    return json({ deleted });
  } catch (error) {
    return serverError(error);
  }
}
