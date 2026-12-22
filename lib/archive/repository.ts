import { randomUUID } from "node:crypto";
import { z } from "zod";
import { databaseError, fail } from "@/lib/server/http";
import { withDemoFeature, type Session } from "@/lib/server/session";
import { digest } from "./normalize";
import {
  importStepSize,
  memoryCategories,
  providers,
  type ArchiveProvider,
  type ArchiveThread,
  type ImportBatch,
  type MemoryFact,
  type NormalizedThread,
  type ThreadSummary,
} from "./types";

type DemoArchive = {
  batches: (ImportBatch & { raw?: string; staged: NormalizedThread[] })[];
  threads: ArchiveThread[];
  facts: MemoryFact[];
};

type ThreadRow = Omit<ThreadSummary, "date"> & { content: NormalizedThread };
type ListFilter = { q?: string; provider?: ArchiveProvider; account?: string; batch?: string; offset?: number };

export const threadPageSize = 50;
const archiveThreadColumns = "id,batch_id,provider,account,title,date,conflict_with,review" as const;
const threadDetailColumns = "id,batch_id,provider,account,title,conflict_with,review,content" as const;
const memoryColumns = "id,category,fact_key,value,status,sensitivity,source_thread_id,source_message_position,source_excerpt,revision,updated_at" as const;
const storageBucket = "personal";

function demo<T>(session: Session, run: (value: DemoArchive) => T) {
  return withDemoFeature(session.user.id, "archive-and-memory", () => ({ batches: [], threads: [], facts: [] }), run);
}

function batchView(batch: DemoArchive["batches"][number]): ImportBatch {
  const { staged, raw, ...publicBatch } = batch;
  void staged;
  void raw;
  return publicBatch;
}

function threadView({ id, batch_id, provider, account, title, date, conflict_with, review }: ArchiveThread): ThreadSummary {
  return { id, batch_id, provider, account, title, date, conflict_with, review };
}

function threadDetail(row: ThreadRow): ArchiveThread {
  const { content, ...rest } = row;
  return { ...content, ...rest };
}

function batchError(error: { code?: string; message?: string }): never {
  if (error.code === "P0002") fail(404, "Aktarım bulunamadı veya bu işlem için hazır değil.");
  databaseError(error);
}

export async function listBatches(session: Session): Promise<ImportBatch[]> {
  if (session.mode === "demo") return demo(session, (state) => state.batches.slice(0, 40).map(batchView));
  const { data, error } = await session.db.from("archive_imports").select("*")
    .eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(40);
  if (error) databaseError(error);
  return data;
}

export async function stageImport(
  session: Session,
  input: { provider: ArchiveProvider; account: string; filename: string; keep: boolean },
  bytes: Buffer,
  threads: NormalizedThread[],
  warnings: string[],
): Promise<ImportBatch> {
  const id = randomUUID();
  const rawPath = input.keep ? session.user.id + "/archive/" + id + "/source" : null;
  const batch = {
    id,
    provider: input.provider,
    account: input.account.normalize("NFKC").trim().replace(/\s+/g, " "),
    filename: input.filename,
    source_hash: digest(bytes),
    raw_path: rawPath,
    total: threads.length,
    warnings,
  };
  if (session.mode === "demo") {
    return demo(session, (state) => {
      const item = {
        ...batch, status: "ready" as const, processed: 0, imported: 0, duplicates: 0, conflicts: 0,
        created_at: new Date().toISOString(), staged: threads, raw: input.keep ? bytes.toString("base64") : undefined,
      };
      state.batches.unshift(item);
      return batchView(item);
    });
  }

  const { db, user } = session;
  const created = await db.from("archive_imports").insert({ ...batch, user_id: user.id });
  if (created.error) databaseError(created.error);
  try {
    let offset = 0;
    let body: NormalizedThread[] = [];
    let size = 2;
    async function flush() {
      if (!body.length) return;
      const stage = await db.rpc("archive_stage", { p_id: id, p_start: offset, p_threads: body });
      if (stage.error) batchError(stage.error);
      offset += body.length;
      body = [];
      size = 2;
    }
    for (const thread of threads) {
      const bytes = Buffer.byteLength(JSON.stringify(thread)) + 1;
      if (body.length >= 30 || size + bytes > 3.5 * 1024 * 1024) await flush();
      body.push(thread);
      size += bytes;
    }
    await flush();
    if (rawPath) {
      const { error } = await db.storage.from(storageBucket).upload(rawPath, bytes, { contentType: "application/octet-stream" });
      if (error) fail(502, "Orijinal dosya özel depoya kaydedilemedi.");
    }
    const ready = await db.rpc("archive_ready", { p_id: id }).single();
    if (ready.error) batchError(ready.error);
    return ready.data as ImportBatch;
  } catch (error) {
    if (rawPath) await db.storage.from(storageBucket).remove([rawPath]);
    await db.from("archive_imports").delete().eq("user_id", user.id).eq("id", id).eq("status", "staging");
    throw error;
  }
}

export async function stepImport(session: Session, id: string, cancel: boolean): Promise<ImportBatch> {
  if (session.mode === "demo") {
    return demo(session, (state) => {
      const batch = state.batches.find((item) => item.id === id);
      if (!batch) fail(404, "Aktarım bulunamadı.");
      if (batch.status === "complete" || batch.status === "cancelled") return batchView(batch);
      if (cancel) {
        batch.staged = [];
        batch.status = "cancelled";
        return batchView(batch);
      }
      for (const thread of batch.staged.splice(0, importStepSize)) {
        const sameIdentity = state.threads.filter((item) =>
          item.identity === thread.identity && item.provider === batch.provider && item.account === batch.account);
        batch.processed += 1;
        if (sameIdentity.some((item) => item.fingerprint === thread.fingerprint)) {
          batch.duplicates += 1;
          continue;
        }
        const conflict = sameIdentity.find((item) => item.conflict_with === null) ?? sameIdentity[0];
        if (conflict) batch.conflicts += 1;
        else batch.imported += 1;
        state.threads.unshift({
          ...thread, id: randomUUID(), batch_id: id, provider: batch.provider, account: batch.account,
          conflict_with: conflict?.id ?? null, review: null,
        });
      }
      batch.status = batch.processed === batch.total ? "complete" : "processing";
      return batchView(batch);
    });
  }

  const { data, error } = await session.db.rpc("archive_step", { p_id: id, p_cancel: cancel }).single();
  if (error) batchError(error);
  return data as ImportBatch;
}

export async function deleteImport(session: Session, id: string) {
  if (session.mode === "demo") {
    demo(session, (state) => {
      const batch = state.batches.find((item) => item.id === id);
      if (!batch) fail(404, "Aktarım bulunamadı.");
      if (batch.status === "processing" || batch.status === "ready") fail(409, "Önce aktarımı iptal edin.");
      const removed = new Set(state.threads.filter((thread) => thread.batch_id === id).map((thread) => thread.id));
      state.threads = state.threads.filter((thread) => !removed.has(thread.id));
      for (const thread of state.threads) if (thread.conflict_with && removed.has(thread.conflict_with)) thread.conflict_with = null;
      for (const fact of state.facts) {
        if (!fact.source_thread_id || !removed.has(fact.source_thread_id)) continue;
        fact.source_thread_id = null;
        fact.source_message_position = null;
        fact.source_excerpt = null;
        fact.revision += 1;
        fact.updated_at = new Date().toISOString();
      }
      state.batches = state.batches.filter((entry) => entry.id !== id);
    });
    return;
  }

  const { db, user } = session;
  const result = await db.from("archive_imports").select("id,raw_path,status").eq("user_id", user.id).eq("id", id).maybeSingle();
  if (result.error) databaseError(result.error);
  if (!result.data) fail(404, "Aktarım bulunamadı.");
  if (result.data.status === "processing" || result.data.status === "ready") fail(409, "Önce aktarımı iptal edin.");
  if (result.data.raw_path) {
    const { error } = await db.storage.from(storageBucket).remove([result.data.raw_path]);
    if (error) fail(502, "Orijinal dosya özel depodan silinemedi.");
  }
  const { error } = await db.from("archive_imports").delete().eq("user_id", user.id).eq("id", id);
  if (error) databaseError(error);
}

export async function downloadOriginal(session: Session, id: string) {
  if (session.mode === "demo") return demo(session, (state) => {
    const batch = state.batches.find((item) => item.id === id);
    if (!batch?.raw) fail(404, "Kaydedilmiş bir orijinal dosya bulunamadı.");
    return { data: new Uint8Array(Buffer.from(batch.raw, "base64")), filename: batch.filename };
  });
  const batch = await session.db.from("archive_imports").select("filename,raw_path")
    .eq("user_id", session.user.id).eq("id", id).maybeSingle();
  if (batch.error) databaseError(batch.error);
  if (!batch.data?.raw_path) fail(404, "Kaydedilmiş bir orijinal dosya bulunamadı.");
  const { data, error } = await session.db.storage.from(storageBucket).download(batch.data.raw_path);
  if (error) fail(502, "Orijinal dosya özel depodan okunamadı.");
  return { data: new Uint8Array(await data.arrayBuffer()), filename: batch.data.filename };
}

function matches(thread: ArchiveThread, filters: ListFilter) {
  if (filters.provider && thread.provider !== filters.provider) return false;
  if (filters.account && thread.account !== filters.account) return false;
  if (filters.batch && thread.batch_id !== filters.batch) return false;
  if (!filters.q) return true;
  return [thread.title, ...thread.messages.map((message) => message.text)]
    .join(" ").slice(0, 250000).toLocaleLowerCase("tr").includes(filters.q.toLocaleLowerCase("tr"));
}

export async function listThreads(session: Session, filters: ListFilter): Promise<ThreadSummary[]> {
  const offset = filters.offset ?? 0;
  if (session.mode === "demo") return demo(session, (state) =>
    state.threads.filter((thread) => matches(thread, filters)).slice(offset, offset + threadPageSize).map(threadView));

  let query = session.db.from("archive_threads").select(archiveThreadColumns).eq("user_id", session.user.id);
  if (filters.q) query = query.ilike("search_text", "%" + filters.q.replace(/[\\%_]/g, "\\$&") + "%");
  if (filters.provider) query = query.eq("provider", filters.provider);
  if (filters.account) query = query.eq("account", filters.account);
  if (filters.batch) query = query.eq("batch_id", filters.batch);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + threadPageSize - 1);
  if (error) databaseError(error);
  return data as ThreadSummary[];
}

export async function getThread(session: Session, id: string): Promise<ArchiveThread> {
  if (session.mode === "demo") return demo(session, (state) => {
    const thread = state.threads.find((item) => item.id === id);
    if (!thread) fail(404, "Sohbet bulunamadı.");
    return thread;
  });
  const { data, error } = await session.db.from("archive_threads").select(threadDetailColumns)
    .eq("user_id", session.user.id).eq("id", id).maybeSingle();
  if (error) databaseError(error);
  if (!data) fail(404, "Sohbet bulunamadı.");
  return threadDetail(data as ThreadRow);
}

export async function reviewThread(session: Session, id: string, review: "kept" | "archived") {
  if (session.mode === "demo") {
    return demo(session, (state) => {
      const thread = state.threads.find((item) => item.id === id && item.conflict_with);
      if (!thread) fail(404, "İncelenecek sohbet sürümü bulunamadı.");
      thread.review = review;
      return threadView(thread);
    });
  }
  const { data, error } = await session.db.from("archive_threads").update({ review }).eq("user_id", session.user.id)
    .eq("id", id).not("conflict_with", "is", null).select(archiveThreadColumns).maybeSingle();
  if (error) databaseError(error);
  if (!data) fail(404, "İncelenecek sohbet sürümü bulunamadı.");
  return data as ThreadSummary;
}

export const threadFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  provider: z.enum(providers).optional(),
  account: z.string().trim().max(80).optional(),
  batch: z.uuid().optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional(),
});

export const memorySchema = z.object({
  category: z.enum(memoryCategories),
  fact_key: z.string().trim().min(1).max(100),
  value: z.string().trim().min(1).max(4000),
  status: z.enum(["confirmed", "suggested", "hidden"]),
  sensitivity: z.enum(["normal", "sensitive"]),
  source_thread_id: z.uuid().nullable(),
  source_message_position: z.number().int().nonnegative().max(200000).nullable(),
}).strict().refine((input) => (input.source_thread_id === null) === (input.source_message_position === null));

type MemoryInput = z.infer<typeof memorySchema>;

export async function listMemory(session: Session): Promise<MemoryFact[]> {
  if (session.mode === "demo") return demo(session, (state) => state.facts.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  const facts: MemoryFact[] = [];
  for (let page = 0; page < 10; page += 1) {
    const { data, error } = await session.db.from("memory_facts").select(memoryColumns).eq("user_id", session.user.id)
      .order("updated_at", { ascending: false }).order("id", { ascending: false }).range(page * 100, page * 100 + 99);
    if (error) databaseError(error);
    facts.push(...data as MemoryFact[]);
    if (data.length < 100) return facts;
  }
  return facts;
}

export async function writeMemory(
  session: Session,
  input: MemoryInput,
  edit?: { id: string; revision: number },
): Promise<MemoryFact> {
  if (session.mode === "demo") {
    return demo(session, (state) => {
      const existing = edit && state.facts.find((item) => item.id === edit.id);
      if (edit && (!existing || edit.revision !== existing.revision)) fail(409, "Hafıza kaydı değişti. Yenileyip tekrar deneyin.");
      if (state.facts.some((item) => item.id !== edit?.id && item.category === input.category &&
          item.fact_key.toLowerCase() === input.fact_key.toLowerCase())) {
        fail(409, "Bu kategoride aynı ada sahip bir hafıza kaydı var.", "duplicate");
      }
      const source = state.threads.find((item) => item.id === input.source_thread_id);
      const message = input.source_message_position !== null ? source?.messages[input.source_message_position] : null;
      if (input.source_thread_id && !message?.text.trim()) fail(422, "Kaynak mesaj bulunamadı.");
      const fact = {
        ...input, id: edit?.id ?? randomUUID(), revision: (existing ? existing.revision : 0) + 1,
        updated_at: new Date().toISOString(), source_excerpt: message?.text.slice(0, 280) ?? null,
      };
      state.facts = state.facts.filter((item) => item.id !== fact.id).concat(fact);
      return fact;
    });
  }

  if (input.source_thread_id && input.source_message_position !== null) {
    const thread = await getThread(session, input.source_thread_id);
    if (!thread.messages[input.source_message_position]?.text.trim()) fail(422, "Kaynak mesaj bulunamadı.");
  }
  const query = session.db.from("memory_facts");
  const stored = edit
    ? await query.update(input).eq("user_id", session.user.id).eq("id", edit.id).eq("revision", edit.revision).select(memoryColumns).maybeSingle()
    : await query.insert({ ...input, user_id: session.user.id }).select(memoryColumns).single();
  if (stored.error) databaseError(stored.error);
  if (!stored.data) fail(409, "Hafıza kaydı değişti. Yenileyip tekrar deneyin.");
  return stored.data as MemoryFact;
}

export async function deleteMemory(session: Session, id: string, revision: number) {
  if (session.mode === "demo") {
    demo(session, (state) => {
      const index = state.facts.findIndex((item) => item.id === id && item.revision === revision);
      if (index < 0) fail(409, "Hafıza kaydı değişti. Yenileyip tekrar deneyin.");
      state.facts.splice(index, 1);
    });
    return;
  }
  const { data, error } = await session.db.from("memory_facts").delete()
    .eq("id", id).eq("user_id", session.user.id).eq("revision", revision).select("id").maybeSingle();
  if (error) databaseError(error);
  if (!data) fail(409, "Hafıza kaydı değişti. Yenileyip tekrar deneyin.");
}

export async function archiveForExport(session: Session, filters: ListFilter): Promise<ArchiveThread[]> {
  const threads: ArchiveThread[] = [];
  let bytes = 0;
  function add(thread: ArchiveThread) {
    bytes += Buffer.byteLength(JSON.stringify(thread));
    if (bytes > 16 * 1024 * 1024 || threads.length >= 2000) {
      fail(413, "Arşiv tek dışa aktarım sınırını aşıyor. Bir hesap, aktarım veya sohbet seçin.");
    }
    threads.push(thread);
  }
  if (session.mode === "demo") {
    return demo(session, (state) => {
      for (const thread of state.threads.filter((thread) => matches(thread, filters))) add(thread);
      return threads;
    });
  }
  for (let offset = 0; offset <= 2000; offset += 10) {
    let query = session.db.from("archive_threads").select(threadDetailColumns).eq("user_id", session.user.id);
    if (filters.provider) query = query.eq("provider", filters.provider);
    if (filters.account) query = query.eq("account", filters.account);
    if (filters.batch) query = query.eq("batch_id", filters.batch);
    const { data, error } = await query.order("created_at", { ascending: true }).order("id").range(offset, offset + 9);
    if (error) databaseError(error);
    for (const row of data as ThreadRow[]) add(threadDetail(row));
    if (data.length < 10) break;
  }
  return threads;
}

export const portableMemorySchema = z.object({
  version: z.literal(1),
  scope: z.literal("memory"),
  facts: z.array(z.object({
    category: z.enum(memoryCategories),
    fact_key: z.string().trim().min(1).max(100).regex(/^[^\x00]+$/u),
    value: z.string().trim().min(1).max(4000).regex(/^[^\x00]+$/u),
    sensitivity: z.enum(["normal", "sensitive"]),
  })).max(1000),
});

type PortableFact = z.infer<typeof portableMemorySchema>["facts"][number];

export type MemoryImportReport = { imported: number; duplicates: number; conflicts: number; conflictingKeys: string[] };

export async function importMemory(session: Session, facts: PortableFact[]): Promise<MemoryImportReport> {
  if (session.mode === "demo") {
    return demo(session, (state) => {
      const report: MemoryImportReport = { imported: 0, duplicates: 0, conflicts: 0, conflictingKeys: [] };
      for (const fact of facts) {
        const existing = state.facts.find((item) => item.category === fact.category && item.fact_key.toLowerCase() === fact.fact_key.toLowerCase());
        if (!existing) {
          state.facts.push({
            ...fact, id: randomUUID(), revision: 1, status: "suggested", updated_at: new Date().toISOString(),
            source_thread_id: null, source_message_position: null, source_excerpt: null,
          });
          report.imported += 1;
        } else if (existing.value === fact.value && existing.sensitivity === fact.sensitivity) {
          report.duplicates += 1;
        } else {
          report.conflicts += 1;
          if (report.conflictingKeys.length < 20) report.conflictingKeys.push(fact.fact_key);
        }
      }
      return report;
    });
  }
  const { data, error } = await session.db.rpc("import_memory_facts", { p_facts: facts });
  if (error) databaseError(error);
  return data as MemoryImportReport;
}
