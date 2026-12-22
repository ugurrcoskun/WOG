import { z } from "zod";
import { fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { deleteMemory, memorySchema, writeMemory } from "@/lib/archive/repository";

type Context = { params: Promise<{ id: string }> };
const revision = z.number().int().positive();

async function factId(context: Context) {
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) fail(404, "Hafıza kaydı bulunamadı.");
  return id.data;
}

export const PATCH = route<Context>(async (request, context) => {
  const session = await requireSession();
  const body = z.object({ fact: memorySchema, revision }).strict().safeParse(await readJson(request));
  if (!body.success) fail(422, "Geçerli bir hafıza kaydı girin.");
  return Response.json({ fact: await writeMemory(session, body.data.fact, { id: await factId(context), revision: body.data.revision }) });
});

export const DELETE = route<Context>(async (request, context) => {
  const session = await requireSession();
  const body = z.object({ revision, confirm: z.literal(true) }).strict().safeParse(await readJson(request));
  if (!body.success) fail(422, "Silme işlemini doğrulayın.");
  await deleteMemory(session, await factId(context), body.data.revision);
  return Response.json({ deleted: true });
});
