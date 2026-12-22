import { z } from "zod";
import { NextResponse } from "next/server";
import { fail, readJson, route } from "@/lib/server/http";
import { aiProviders, providerList, removeProvider, saveProvider } from "@/lib/server/provider";
import { requireSession } from "@/lib/server/session";

export const GET = route(async () => NextResponse.json(await providerList(await requireSession())));
const write = z.object({
  provider: aiProviders,
  model: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9._:/-]+$/),
  api_key: z.string().trim().min(10).max(512).regex(/^[!-~]+$/).optional(),
  monthly_limit: z.number().int().min(1).max(1000),
}).strict();
export const POST = route(async request => {
  const session = await requireSession();
  const input = write.safeParse(await readJson(request));
  if (!input.success) fail(400, "Model, anahtar veya aylık sınır geçersiz.");
  await saveProvider(session, input.data);
  return NextResponse.json({ ok: true });
});
export const DELETE = route(async request => {
  const session = await requireSession();
  const parsed = z.object({provider: aiProviders}).strict().safeParse(await readJson(request));
  if (!parsed.success) fail(400, "Sağlayıcı seçin.");
  await removeProvider(session, parsed.data.provider);
  return NextResponse.json({ ok: true });
});
