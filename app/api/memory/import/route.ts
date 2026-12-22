import { fail, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { boundedForm } from "@/lib/archive/form";
import { readPortableMemory } from "@/lib/archive/files";
import { ImportError } from "@/lib/archive/normalize";
import { importMemory, portableMemorySchema } from "@/lib/archive/repository";

export const POST = route(async (request) => {
  const session = await requireSession();
  const form = await boundedForm(request);
  const file = form.get("file");
  if (!(file instanceof File)) fail(422, "Bir Akış hafıza dosyası seçin.");
  let parsed: unknown;
  try {
    const text = await readPortableMemory(Buffer.from(await file.arrayBuffer()), file.name);
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof ImportError) fail(422, error.message);
    fail(422, "Akış hafıza dosyası okunamadı.");
  }
  const validated = portableMemorySchema.safeParse(parsed);
  if (!validated.success) fail(422, "Desteklenen bir Akış hafıza dışa aktarımı seçin.");
  return Response.json({ report: await importMemory(session, validated.data.facts) });
});
