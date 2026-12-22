import { fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { listMemory, memorySchema, writeMemory } from "@/lib/archive/repository";

export const GET = route(async () => Response.json({ facts: await listMemory(await requireSession()) }));

export const POST = route(async (request) => {
  const session = await requireSession();
  const body = memorySchema.safeParse(await readJson(request));
  if (!body.success) fail(422, "Geçerli bir ad, değer ve hafıza kategorisi girin.");
  return Response.json({ fact: await writeMemory(session, body.data) }, { status: 201 });
});
