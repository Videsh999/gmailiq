import { createComposeDrafts } from "@/lib/store";
import { badRequest, json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      toName?: string;
      toEmail?: string;
      purpose?: string;
      kind?: "outreach" | "support";
    };
    if (!body.toName || !body.purpose) return badRequest("toName and purpose are required");
    const drafts = await createComposeDrafts({
      toName: body.toName,
      toEmail: body.toEmail ?? "",
      purpose: body.purpose,
      kind: body.kind === "support" ? "support" : "outreach",
    });
    return json({ drafts });
  } catch (error) {
    return serverError(error);
  }
}
