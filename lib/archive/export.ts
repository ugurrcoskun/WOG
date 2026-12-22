import { strToU8, zipSync } from "fflate";
import { fail } from "@/lib/server/http";
import { memoryCategoryLabels, providerLabels, type ArchiveThread, type MemoryFact } from "./types";

export function downloadData(
  format: "json" | "md" | "zip",
  basename: string,
  data: Record<string, unknown>,
  markdown: string,
  original?: { data: Uint8Array; filename: string },
) {
  const json = JSON.stringify(data, null, 2);
  const pack: Record<string, Uint8Array> = {
    [basename + ".json"]: strToU8(json),
    [basename + ".md"]: strToU8(markdown),
  };
  if (original) pack["original/" + original.filename.replace(/[\\/]/g, "_")] = original.data;
  const body = format === "zip" ? new Uint8Array(zipSync(pack, { level: 1 })) : format === "md" ? markdown : json;
  if ((typeof body === "string" ? Buffer.byteLength(body) : body.byteLength) > 4.25 * 1024 * 1024) {
    fail(413, "Dışa aktarım dosyası boyut sınırını aşıyor. Daha küçük bir kapsam seçin veya ZIP biçimini kullanın.");
  }
  return new Response(body, {
    headers: {
      "Content-Type": format === "zip" ? "application/zip" : format === "md" ? "text/markdown; charset=utf-8" : "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + basename + "." + format + '"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function heading(value: string) {
  return value.replace(/[\n\r]/g, " ").replace(/[\\<>&#`*_\[\]]/g, "\\$&");
}

function fenced(text: string) {
  let length = 2;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length);
  const delimiter = "`".repeat(length + 1);
  return delimiter + "text\n" + text + "\n" + delimiter;
}

export function memoryExport(facts: MemoryFact[], sensitive: boolean, ids?: string[]) {
  const selected = facts.filter((fact) => fact.status === "confirmed" &&
    (sensitive || fact.sensitivity === "normal") && (!ids || ids.includes(fact.id)));
  const records = selected.map(({ id, category, fact_key, value, status, sensitivity, source_thread_id, source_message_position, updated_at }) => ({
    id, category, fact_key, value, status, sensitivity, source_thread_id, source_message_position, updated_at,
  }));
  const markdown = "# Akış · Kişisel bağlam\n\n" + records.map((fact) =>
    "## " + heading(fact.fact_key) + "\n\n" + memoryCategoryLabels[fact.category] + "\n\n" + fenced(fact.value)
  ).join("\n\n");
  return { data: { version: 1, scope: "memory", exportedAt: new Date().toISOString(), facts: records }, markdown };
}

export function archiveExport(threads: ArchiveThread[]) {
  const markdown = "# Akış · Sohbet arşivi\n\n" + threads.map((thread) =>
    "## " + heading(thread.title) + "\n\n" + providerLabels[thread.provider] + " · " + heading(thread.account) + "\n\n" +
    thread.messages.map((message) =>
      "### " + heading(message.role) + (message.branch ? " (alternatif dal)" : "") + "\n\n" + fenced(message.text)
    ).join("\n\n")
  ).join("\n\n");
  return { data: { version: 1, scope: "archive", exportedAt: new Date().toISOString(), threads }, markdown };
}
