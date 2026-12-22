import { createHash } from "node:crypto";
import { parseDocument, DomUtils } from "htmlparser2";
import type { ArchivedMessage, ArchiveProvider, NormalizedThread } from "./types";

type JsonRecord = Record<string, unknown>;
type ThreadData = Omit<NormalizedThread, "fingerprint" | "identity" | "file" | "index">;

const maxThreads = 2000;
const maxThreadBytes = 3 * 1024 * 1024;
const noDisplay = new Set(["script", "style", "template", "noscript", "svg", "iframe", "object", "head", "textarea"]);
const block = new Set(["article", "br", "dd", "div", "dl", "dt", "h1", "h2", "h3", "h4", "li", "p", "pre", "section", "tr"]);

export class ImportError extends Error {}

export function digest(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : undefined;
}

function string(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function date(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && !/(?:Z|(?:GMT|UTC)|[+-]\d\d:?\d\d)$/i.test(value.trim())) return null;
  const parsed = new Date(typeof value === "number" ? value * 1000 : value);
  const year = parsed.getUTCFullYear();
  return year >= 1 && year <= 9999 ? parsed.toISOString() : null;
}

function textParts(value: unknown): string {
  const direct = string(value);
  if (direct) return direct;
  if (!Array.isArray(value)) return "";
  return value.map((part) => string(part) ?? string(record(part)?.text) ?? "").filter(Boolean).join("\n");
}

function threadTitle(value: unknown, fallback: string): string {
  return (string(value)?.trim() ?? fallback).slice(0, 250);
}

function without(obj: JsonRecord, ...keys: string[]) {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));
}

function chatGpt(thread: JsonRecord): ThreadData | null {
  const mapping = record(thread.mapping);
  if (!mapping) return null;

  const keys = Object.keys(mapping);
  const shown = new Set<string>();
  const chain: string[] = [];
  let cursor = string(thread.current_node);
  if (!cursor || !Object.hasOwn(mapping, cursor)) {
    const leaves = keys.filter((key) => {
      const entry = record(mapping[key]);
      return record(entry?.message) && Array.isArray(entry?.children) && entry.children.length === 0;
    });
    cursor = leaves.at(-1) ?? null;
  }
  while (cursor && Object.hasOwn(mapping, cursor) && !shown.has(cursor)) {
    shown.add(cursor);
    chain.push(cursor);
    cursor = string(record(mapping[cursor])?.parent);
  }

  const ids = [...chain.reverse(), ...keys.filter((id) => !shown.has(id))];
  const messages = ids.flatMap((id) => {
    const entry = record(mapping[id]);
    const raw = record(entry?.message);
    if (!raw) return [];
    const content = record(raw.content);
    const text = textParts(content?.parts) || textParts(content?.text);
    if (!text && !content) return [];
    return [{
      role: string(record(raw.author)?.role) ?? "unknown",
      text,
      providerId: string(raw.id) ?? id,
      time: date(raw.create_time),
      parentId: string(entry?.parent),
      branch: shown.size > 0 && !shown.has(id),
      raw: entry,
    }];
  });
  if (!messages.length) return null;
  return {
    providerId: string(thread.id) ?? string(thread.conversation_id),
    title: threadTitle(thread.title, "ChatGPT sohbeti"),
    date: date(thread.create_time) ?? messages.find((message) => message.time)?.time ?? null,
    format: "chatgpt-mapping",
    original: without(thread, "mapping"),
    messages,
  };
}

function arrayThread(thread: JsonRecord, provider: "claude" | "generic"): ThreadData | null {
  const claude = provider === "claude";
  const source = claude ? thread.chat_messages : thread.messages;
  if (!Array.isArray(source)) return null;
  const messages: ArchivedMessage[] = source.flatMap((value) => {
    const raw = record(value);
    if (!raw) return [];
    const role = string(raw.sender ?? raw.role) ?? "unknown";
    const text = textParts(raw.text) || textParts(raw.content);
    if (!text && !Array.isArray(raw.content)) return [];
    return [{
      role: role === "human" ? "user" : role,
      text,
      providerId: string(raw.uuid ?? raw.id),
      time: date(raw.created_at ?? raw.timestamp ?? raw.time),
      parentId: string(raw.parent_message_uuid ?? raw.parent_id ?? raw.parentId),
      branch: raw.branch === true,
      raw,
    }];
  });
  if (!messages.length) return null;
  return {
    providerId: string(thread.uuid ?? thread.id),
    title: threadTitle(thread.name ?? thread.title, claude ? "Claude sohbeti" : "Sohbet"),
    date: date(thread.created_at ?? thread.timestamp ?? thread.date) ?? messages.find((message) => message.time)?.time ?? null,
    format: claude ? "claude-chat-messages" : "generic-messages",
    original: without(thread, "chat_messages", "messages"),
    messages,
  };
}

function geminiActivity(item: JsonRecord): ThreadData | null {
  const title = string(item.title);
  const stamp = date(item.time);
  const prompt = title && /^(?:Prompted|Asked|Sordunuz|İstem verildi)\s*[:–-]?\s+(\S[\s\S]*)$/i.exec(title)?.[1];
  if (!prompt || !stamp) return null;
  const detail = Array.isArray(item.details) ? item.details : [];
  const explicitResponse = string(item.response) ?? detail.map((entry) => string(record(entry)?.response)).find(Boolean) ?? null;
  return {
    providerId: string(item.id),
    title: threadTitle(prompt, "Gemini etkinliği"),
    date: stamp,
    format: "gemini-my-activity",
    original: item,
    messages: [
      { role: "user", text: prompt, providerId: null, time: stamp, parentId: null, branch: false, raw: null },
      ...(explicitResponse ? [{
        role: "assistant", text: explicitResponse, providerId: null, time: null, parentId: null, branch: false, raw: null,
      }] : []),
    ],
  };
}

function wrap(thread: ThreadData, file: string, index: number): NormalizedThread {
  const fingerprint = digest(JSON.stringify([
    thread.title,
    thread.date,
    thread.messages.map((message) => [message.role, message.text, message.time, message.providerId, message.parentId, message.branch]),
  ]));
  const identity = thread.providerId ? digest(thread.providerId) : fingerprint;
  const entry = { ...thread, file, index, identity, fingerprint };
  if (Buffer.byteLength(JSON.stringify(entry)) > maxThreadBytes) {
    throw new ImportError("Bir sohbet izin verilen boyutu aşıyor. Bu sohbeti daha küçük parçalar halinde aktarın.");
  }
  return entry;
}

function validateJson(value: unknown) {
  const stack = [{ value, depth: 0 }];
  while (stack.length) {
    const item = stack.pop()!;
    if (item.depth > 80 || (typeof item.value === "string" && /\u0000|[\uD800-\uDFFF]/u.test(item.value))) {
      throw new ImportError("JSON geçersiz karakter veya aşırı iç içe yapı içeriyor.");
    }
    if (item.value && typeof item.value === "object") {
      for (const key of Object.keys(item.value)) {
        if (/\u0000|[\uD800-\uDFFF]/u.test(key)) throw new ImportError("JSON geçersiz bir alan adı içeriyor.");
        stack.push({ value: (item.value as JsonRecord)[key], depth: item.depth + 1 });
      }
    }
  }
}

function fromJson(content: string, provider: ArchiveProvider): { threads: (ThreadData | null)[]; warnings: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new ImportError("Geçerli bir JSON dosyası seçin.");
  }
  validateJson(parsed);
  const outer = record(parsed);
  const items: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(outer?.conversations) ? outer.conversations : [parsed];
  if (items.length > maxThreads) throw new ImportError("Bu dosyada 2.000'den fazla sohbet var. Daha küçük dosyalara bölün.");
  const threads = items.map((value) => {
    const item = record(value);
    if (!item) return null;
    if (provider === "chatgpt") return chatGpt(item);
    if (provider === "gemini") return geminiActivity(item);
    return arrayThread(item, provider);
  });
  const unknown = threads.filter((thread) => thread === null).length;
  const warnings = unknown ? [unknown + " kayıt seçilen sağlayıcının sohbet biçimiyle eşleşmedi."] : [];
  if (provider === "gemini" && threads.some(Boolean)) {
    warnings.push("Gemini Etkinliğim bir etkinlik günlüğüdür. Tam sohbeti ve model yanıtlarını her zaman içermez.");
  }
  return { threads, warnings };
}

type Node = ReturnType<typeof parseDocument>["children"][number];

function htmlText(nodes: Node[], excluded: ReadonlySet<Node> = new Set()): string {
  const stack = nodes.slice().reverse();
  const text: string[] = [];
  while (stack.length) {
    const node = stack.pop()!;
    if (excluded.has(node)) continue;
    if (node.type === "text") text.push(node.data);
    if (node.type === "tag" && !noDisplay.has(node.name)) {
      if (block.has(node.name)) text.push("\n");
      for (let index = node.children.length - 1; index >= 0; index -= 1) stack.push(node.children[index]);
    }
  }
  return text.join("").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function hasClass(node: Node, classname: string) {
  return node.type === "tag" && (node.attribs.class ?? "").split(/\s+/).includes(classname);
}

function fromHtml(content: string, provider: ArchiveProvider, filename: string) {
  const document = parseDocument(content);
  if (provider === "gemini") {
    const rows = DomUtils.findAll((node) => hasClass(node, "outer-cell"), document.children);
    return {
      threads: rows.slice(0, maxThreads + 1).map((row) => {
        const cell = DomUtils.findOne((node) => hasClass(node, "content-cell") && !hasClass(node, "mdl-typography--caption"), [row]);
        if (!cell) return null;
        const excluded = new Set<Node>();
        for (const el of DomUtils.findAll((node) => hasClass(node, "mdl-typography--caption"), cell.children)) excluded.add(el);
        const segments = htmlText(cell.children, excluded).split("\n").map((line) => line.trim()).filter(Boolean);
        const time = segments.at(-1);
        return geminiActivity({ title: segments.slice(0, -1).join("\n"), time });
      }),
      warnings: ["Gemini Etkinliğim HTML dosyasından yalnızca tanınan istemler alındı. Tam sohbetler veya yanıtlar bulunmayabilir."],
    };
  }
  if (provider !== "generic") return { threads: [], warnings: [] };
  const title = DomUtils.findOne((node) => node.name === "h1" || node.name === "title", document.children);
  const body = DomUtils.findOne((node) => node.name === "body", document.children);
  const text = htmlText(body?.children ?? document.children);
  return {
    threads: text ? [plainText(text, title ? htmlText(title.children) : filename, "generic-html")] : [],
    warnings: ["HTML, düz metne dönüştürüldü. Etkileşimli içerik ve ekler görüntülenmez."],
  };
}

function plainText(text: string, title: string, format: string): ThreadData {
  return {
    providerId: null,
    title: threadTitle(title, "Metin"),
    date: null,
    format,
    original: null,
    messages: [{ role: "unknown", text, time: null, providerId: null, parentId: null, branch: false, raw: null }],
  };
}

export function normalizeFile(content: string, filename: string, provider: ArchiveProvider) {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  const text = content.replace(/^\uFEFF/, "");
  let result: { threads: (ThreadData | null)[]; warnings: string[] };
  if (extension === "json") result = fromJson(text, provider);
  else if (extension === "html" || extension === "htm") result = fromHtml(text, provider, filename);
  else if (provider === "generic" && (extension === "md" || extension === "txt")) {
    const firstHeading = /^#\s+(.+)$/m.exec(text)?.[1];
    result = { threads: text.trim() ? [plainText(text, firstHeading ?? filename, "generic-" + extension)] : [], warnings: [] };
  } else result = { threads: [], warnings: [] };

  if (result.threads.length > maxThreads) throw new ImportError("Bu dosyada 2.000'den fazla sohbet var. Daha küçük dosyalara bölün.");
  return {
    threads: result.threads.flatMap((thread, index) => thread ? [wrap(thread, filename, index)] : []),
    warnings: result.warnings,
  };
}
