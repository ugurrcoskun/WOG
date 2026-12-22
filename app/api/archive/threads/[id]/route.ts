import { z } from "zod";
import { fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { getThread, reviewThread } from "@/lib/archive/repository";

type Context = { params: Promise<{ id: string }> };

async function threadId(context: Context) {
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) fail(404, "Sohbet bulunamadı.");
  return id.data;
}

export const GET = route<Context>(async (_, context) => {
  const session = await requireSession();
  const { original, messages, ...thread } = await getThread(session, await threadId(context));
  void original;
  return Response.json({ thread: { ...thread, messages: messages.map(({ raw, ...message }) => {
    void raw;
    return message;
  }) } });
});

export const PATCH = route<Context>(async (request, context) => {
  const session = await requireSession();
  const body = z.object({ review: z.enum(["kept", "archived"]) }).strict().safeParse(await readJson(request));
  if (!body.success) fail(422, "Bir inceleme sonucu seçin.");
  const thread = await reviewThread(session, await threadId(context), body.data.review);
  return Response.json({ thread });
});
