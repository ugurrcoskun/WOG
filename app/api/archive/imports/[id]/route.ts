import { z } from "zod";
import { fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { deleteImport, downloadOriginal, stepImport } from "@/lib/archive/repository";

type Context = { params: Promise<{ id: string }> };
const operation = z.object({ action: z.enum(["step", "cancel"]) }).strict();

async function batchId(context: Context) {
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) fail(404, "Aktarım bulunamadı.");
  return id.data;
}

export const GET = route<Context>(async (_, context) => {
  const session = await requireSession();
  const original = await downloadOriginal(session, await batchId(context));
  const filename = encodeURIComponent(original.filename).replace(/['()*]/g, (character) =>
    "%" + character.charCodeAt(0).toString(16).toUpperCase());
  return new Response(original.data, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

export const PATCH = route<Context>(async (request, context) => {
  const session = await requireSession();
  const parsed = operation.safeParse(await readJson(request));
  if (!parsed.success) fail(422, "Geçerli bir aktarım işlemi seçin.");
  const batch = await stepImport(session, await batchId(context), parsed.data.action === "cancel");
  return Response.json({ batch });
});

export const DELETE = route<Context>(async (request, context) => {
  const session = await requireSession();
  const body = z.object({ confirm: z.literal(true) }).strict().safeParse(await readJson(request));
  if (!body.success) fail(422, "Silme işlemini doğrulayın.");
  await deleteImport(session, await batchId(context));
  return Response.json({ deleted: true });
});
