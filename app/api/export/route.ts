import { z } from "zod";
import { fail, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { archiveExport, downloadData, memoryExport } from "@/lib/archive/export";
import { archiveForExport, downloadOriginal, getThread, listMemory } from "@/lib/archive/repository";
import { providers } from "@/lib/archive/types";

export const maxDuration = 60;

const options = z.object({
  scope: z.enum(["memory", "archive"]),
  format: z.enum(["json", "md", "zip"]),
  sensitive: z.literal("1").optional(),
  original: z.literal("1").optional(),
  provider: z.enum(providers).optional(),
  account: z.string().max(80).optional(),
  batch: z.uuid().optional(),
  selected: z.uuid().optional(),
}).strict();

export const GET = route(async (request) => {
  const session = await requireSession();
  const url = new URL(request.url);
  const ids = url.searchParams.getAll("fact");
  url.searchParams.delete("fact");
  const query = options.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success || ids.length > 50 || ids.some((id) => !z.uuid().safeParse(id).success)) {
    fail(422, "Dışa aktarım kapsamı geçerli değil.");
  }
  const { scope, format, sensitive, selected, provider, account, batch, original } = query.data;
  if (scope === "memory") {
    const exported = memoryExport(await listMemory(session), sensitive === "1", ids.length ? ids : undefined);
    return downloadData(format, "akis-hafiza", exported.data, exported.markdown);
  }
  if (original && (format !== "zip" || !batch || selected || provider || account)) {
    fail(422, "Orijinal dosyayı almak için tek bir aktarımı ZIP olarak seçin.");
  }
  const threads = selected ? [await getThread(session, selected)] : await archiveForExport(session, { provider, account, batch });
  const originalFile = original && batch ? await downloadOriginal(session, batch) : undefined;
  const exported = archiveExport(threads);
  return downloadData(format, "akis-sohbet-arsivi", exported.data, exported.markdown, originalFile);
});
