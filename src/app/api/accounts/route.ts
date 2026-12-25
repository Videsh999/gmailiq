import { createIsolatedAccount, getWorkspace } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; displayName?: string };
    if (!body.email) return badRequest("email is required");
    const id = await createIsolatedAccount(body.email, body.displayName || body.email);
    return json({ id, workspace: await getWorkspace() });
  } catch (error) {
    return serverError(error);
  }
}
