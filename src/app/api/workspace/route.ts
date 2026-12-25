import { getWorkspace, setActiveAccountId, toggleAction } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await getWorkspace());
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { accountId?: string; actionId?: string; done?: boolean };
    if (body.accountId) {
      await setActiveAccountId(body.accountId);
      return json(await getWorkspace());
    }
    if (body.actionId) {
      await toggleAction(body.actionId, Boolean(body.done));
      return json(await getWorkspace());
    }
    return badRequest("accountId or actionId is required");
  } catch (error) {
    return serverError(error);
  }
}
