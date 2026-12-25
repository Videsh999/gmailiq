import { listRadar } from "@/lib/store";
import { json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ items: await listRadar() });
  } catch (error) {
    return serverError(error);
  }
}
