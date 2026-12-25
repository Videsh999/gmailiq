import { runAutomation } from "@/lib/store";
import { json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return json(await runAutomation("gmail_sync"));
  } catch (error) {
    return serverError(error);
  }
}
