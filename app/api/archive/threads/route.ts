import { fail, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { listThreads, threadFilterSchema, threadPageSize } from "@/lib/archive/repository";

export const GET = route(async (request) => {
  const session = await requireSession();
  const filters = threadFilterSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!filters.success) fail(422, "Geçerli bir arşiv filtresi seçin.");
  const threads = await listThreads(session, filters.data);
  return Response.json({ threads, next: threads.length === threadPageSize ? (filters.data.offset ?? 0) + threads.length : null });
});
