import { listClients } from "@/lib/store";
import { json, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ clients: await listClients() });
  } catch (error) {
    return serverError(error);
  }
}
