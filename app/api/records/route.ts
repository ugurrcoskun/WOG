import { z } from "zod";
import { NextResponse } from "next/server";
import { applicationStates, recordFields, uuid } from "@/lib/shared/model";
import { fail, readJson, route } from "@/lib/server/http";
import { deleteRecord, getRecords, saveRecord } from "@/lib/server/records";
import { requireSession } from "@/lib/server/session";

const target = z.object({ workspace_id: uuid, id: uuid, revision: z.number().int().positive() });
const flags = { request_id: uuid.optional(), allow_overlap: z.boolean().optional(), confirmed: z.boolean().optional() };
const create = recordFields.partial().required({ kind: true, title: true }).extend({ workspace_id: uuid, ...flags }).strict();
const patch = recordFields.partial().extend({ ...target.shape, ...flags }).strict();

export const GET = route(async (request) => {
  const session = await requireSession();
  const query = new URL(request.url).searchParams;
  const scope = uuid.safeParse(query.get("workspace"));
  if (!scope.success) fail(400, "Çalışma alanı seçin.");
  const records = await getRecords(session, scope.data);
  return NextResponse.json({ records });
});

function mutate(update: boolean) {
  return route(async (request) => {
    const session = await requireSession();
    const parsed = (update ? patch : create).safeParse(await readJson(request));
    if (!parsed.success) fail(400, parsed.error.issues[0]?.message || "Kayıt alanlarını kontrol edin.");
    if (parsed.data.kind === "application" && parsed.data.status && !applicationStates.some(s => s === parsed.data.status)) {
      fail(422, "Başvuru durumu geçersiz.");
    }
    const result = await saveRecord(session, parsed.data);
    if (result.status === "duplicate") fail(409, "Bu kayıt zaten var.", "duplicate", { id: result.record?.id });
    if (result.status === "conflict") fail(409, "Bu saat başka bir etkinlikle çakışıyor.", "conflict");
    if (result.status === "stale") fail(409, "Kayıt değişti. Yenileyip tekrar deneyin.", "stale");
    if (result.status === "needs_confirmation") fail(409, "Başvuru gönderimini doğrulayın.", "needs_confirmation");
    if (!result.record || !["created","updated"].includes(result.status)) fail(500, "Kayıt sonucu doğrulanamadı.");
    return NextResponse.json({ ...result, id: result.record.id }, { status: update ? 200 : 201 });
  });
}

export const POST = mutate(false);
export const PATCH = mutate(true);

export const DELETE = route(async request => {
  const session = await requireSession();
  const parsed = target.strict().safeParse(await readJson(request));
  if (!parsed.success) fail(400, "Kaydı ve sürümünü seçin.");
  const row = parsed.data;
  const result = await deleteRecord(session, row.workspace_id, row.id, row.revision);
  if (result === "stale") fail(409, "Kayıt değişti. Sayfayı yenileyin.", "stale");
  if (result !== "deleted") fail(404, "Kayıt bulunamadı.");
  return NextResponse.json({ ok: true });
});
