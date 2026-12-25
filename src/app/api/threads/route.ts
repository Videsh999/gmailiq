import { listThreads } from "@/lib/store";
import { json, serverError } from "@/lib/http";
import type { ThreadFilter } from "@/lib/types";

export const dynamic = "force-dynamic";

const FILTERS = new Set<ThreadFilter>([
  "all",
  "high",
  "medium",
  "low",
  "leads",
  "needs_reply",
  "support",
  "drafts",
  "archived",
  "spam",
]);

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const filterParam = (url.searchParams.get("filter") ?? "all") as ThreadFilter;
    const filter = FILTERS.has(filterParam) ? filterParam : "all";
    const query = url.searchParams.get("q") ?? "";
    return json({ threads: await listThreads(filter, query) });
  } catch (error) {
    return serverError(error);
  }
}
