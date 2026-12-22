import { fail } from "@/lib/server/http";
import { maxUploadBytes } from "./types";

export async function boundedForm(request: Request) {
  const type = request.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data;")) fail(415, "Geçerli bir dosya yüklemesi bekleniyor.");
  const limit = maxUploadBytes + 32 * 1024;
  if (Number(request.headers.get("content-length")) > limit) fail(413, "Yükleme en fazla 4 MiB olabilir.");
  const reader = request.body?.getReader();
  if (!reader) fail(400, "Yükleme boş.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        fail(413, "Yükleme en fazla 4 MiB olabilir.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Response(new Uint8Array(Buffer.concat(chunks, size)), { headers: { "content-type": type } }).formData();
  } catch {
    fail(400, "Dosya yüklemesi okunamadı.");
  }
}

