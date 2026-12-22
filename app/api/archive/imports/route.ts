import { z } from "zod";
import { fail, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { boundedForm } from "@/lib/archive/form";
import { readImport } from "@/lib/archive/files";
import { ImportError } from "@/lib/archive/normalize";
import { listBatches, stageImport } from "@/lib/archive/repository";
import { maxUploadBytes, providers } from "@/lib/archive/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const uploadMetadata = z.object({
  provider: z.enum(providers),
  account: z.string().trim().min(1).max(80).regex(/^[^\p{C}]+$/u).transform((value) => value.normalize("NFKC")).pipe(z.string().max(80)),
});

export const GET = route(async () => Response.json({ batches: await listBatches(await requireSession()) }));

export const POST = route(async (request) => {
  const session = await requireSession();
  const form = await boundedForm(request);
  const file = form.get("file");
  const metadata = uploadMetadata.safeParse({ provider: form.get("provider"), account: form.get("account") });
  if (!metadata.success || !(file instanceof File)) fail(422, "Sağlayıcı, hesap etiketi ve dosyayı seçin.");
  const filename = file.name.trim();
  if (!filename || filename.length > 200 || /[\\/\p{C}]/u.test(filename)) fail(422, "Geçerli bir dosya adı kullanın.");
  if (file.size > maxUploadBytes) fail(413, "Yükleme en fazla 4 MiB olabilir.");
  const bytes = Buffer.from(await file.arrayBuffer());
  let result;
  try {
    result = await readImport(bytes, filename, metadata.data.provider);
  } catch (error) {
    if (error instanceof ImportError) fail(422, error.message);
    throw error;
  }
  const batch = await stageImport(session, { ...metadata.data, filename, keep: form.get("keep") === "on" }, bytes,
    result.threads, result.warnings);
  return Response.json({ batch }, { status: 201 });
});
