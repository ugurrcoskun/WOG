import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { downloadData, memoryExport } from "../../lib/archive/export";
import { readImport, readPortableMemory } from "../../lib/archive/files";
import { normalizeFile } from "../../lib/archive/normalize";
import type { MemoryFact } from "../../lib/archive/types";

const chatSource = {
  id: "abc",
  title: "Conference application",
  create_time: 1797984000,
  current_node: "answer",
  mapping: {
    alternative: { parent: "question", children: [], message: { id: "alternative", author: { role: "assistant" }, content: { parts: ["Alternative"] } } },
    answer: { parent: "question", children: [], message: { id: "answer", author: { role: "assistant" }, content: { parts: ["Answer"] } } },
    question: { parent: "root", children: ["answer", "alternative"], message: { id: "question", author: { role: "user" }, content: { parts: ["I am preparing a draft 🙌"] } } },
    root: { message: null, parent: null, children: ["question"] },
  },
};

describe("private archive normalization", () => {
  it("normalizes ChatGPT branches by ancestry and deduplicates across exports of the same thread", () => {
    const [first] = normalizeFile(JSON.stringify([chatSource]), "conversations.json", "chatgpt").threads;
    const [copy] = normalizeFile(JSON.stringify([{ ...chatSource, update_time: 1 }]), "conversations-2.json", "chatgpt").threads;
    const [changed] = normalizeFile(JSON.stringify([{ ...chatSource, title: "Edited" }]), "conversations.json", "chatgpt").threads;
    expect(first.messages.map((message) => [message.providerId, message.parentId, message.branch])).toEqual([
      ["question", "root", false], ["answer", "question", false], ["alternative", "question", true],
    ]);
    expect(first.messages[0].text).toContain("🙌");
    expect(first.fingerprint).toBe(copy.fingerprint);
    expect(first.identity).toBe(changed.identity);
    expect(first.fingerprint).not.toBe(changed.fingerprint);
  });

  it("uses explicit Claude messages and keeps their original array order", () => {
    const parsed = normalizeFile(JSON.stringify([{
      uuid: "abc", name: "Claude chat", created_at: "2026-12-22T18:00:00+03:00", chat_messages: [
        { uuid: "one", sender: "human", content: [{ type: "text", text: "Hello" }] },
        { uuid: "two", sender: "assistant", text: "World", parent_message_uuid: "one" },
      ],
    }]), "conversations.json", "claude").threads[0];
    expect(parsed.date).toEqual("2026-12-22T15:00:00.000Z");
    expect(parsed.messages.map((message) => [message.role, message.text])).toEqual([["user", "Hello"], ["assistant", "World"]]);
  });

  it("imports only Gemini prompts present in Activity and reports known format gaps", () => {
    const parsed = normalizeFile(JSON.stringify([
      { header: "Gemini Apps", title: "Prompted Hello", time: "2026-12-22T15:00:00Z" },
      { header: "Gemini Apps", title: "Used Gemini", time: "2026-12-22T12:00:00Z" },
    ]), "MyActivity.json", "gemini");
    expect(parsed.threads).toHaveLength(1);
    expect(parsed.threads[0].messages).toEqual([expect.objectContaining({ role: "user", text: "Hello" })]);
    expect(parsed.warnings).toHaveLength(2);
    const html = '<section class="outer-cell"><div class="content-cell">Prompted Hello<br>Dec 22, 2026 15:00:00 UTC</div></section>';
    expect(normalizeFile(html, "MyActivity.html", "gemini").threads[0].messages[0].text).toBe("Hello");
  });

  it("converts HTML to inert text and does not accept unrelated data as chats", async () => {
    const html = "<h1>Chat</h1><p>Safe &amp; sound</p><script>alert(1)</script><iframe src='https://example.com'>bad</iframe>";
    const result = await readImport(Buffer.from(html), "chat.html", "generic");
    expect(result.threads[0].messages[0].text).toEqual("Chat\nSafe & sound");
    await expect(readImport(Buffer.from('[{"email":"a@example.test"}]'), "users.json", "chatgpt")).rejects.toThrow(/sohbet bulunamadı/);
  });

  it("checks ZIP paths, ratios and entry counts before opening source files", async () => {
    const contents = strToU8(JSON.stringify([chatSource]));
    const archive = Buffer.from(zipSync({ "conversations.json": contents, "user.json": strToU8("private"), "photo.png": new Uint8Array([1]) }));
    const parsed = await readImport(archive, "data.zip", "chatgpt");
    expect(parsed.threads).toHaveLength(1);
    expect(parsed.warnings.join(" ")).toContain("2 dosya atlandı");

    const traversal = Buffer.from(zipSync({ "../conversations.json": contents }));
    await expect(readImport(traversal, "data.zip", "chatgpt")).rejects.toThrow(/yapısı güvenli değil|geçersiz yol/);

    const bomb = Buffer.from(zipSync({ "readme.txt": strToU8("x".repeat(1024 * 1024)) }, { level: 9 }));
    await expect(readImport(bomb, "data.zip", "generic")).rejects.toThrow(/sıkıştırma sınırını/);

    const many = Object.fromEntries(Array.from({ length: 601 }, (_, index) => ["x" + index + ".txt", new Uint8Array()]));
    await expect(readImport(Buffer.from(zipSync(many)), "data.zip", "generic")).rejects.toThrow(/en fazla 600/);
  });
});

describe("scoped memory export", () => {
  const fact: MemoryFact = {
    id: "one", category: "preference", fact_key: "Preferred format", value: "<script>unsafe</script>", status: "confirmed",
    sensitivity: "normal", revision: 1, source_thread_id: null, source_message_position: null,
    source_excerpt: null, updated_at: "2026-12-22T00:00:00Z",
  };

  it("excludes suggestions, hidden memories and sensitive facts by default", async () => {
    const records: MemoryFact[] = [
      fact, { ...fact, id: "two", sensitivity: "sensitive" }, { ...fact, id: "three", status: "suggested" },
      { ...fact, id: "four", status: "hidden" },
    ];
    expect(memoryExport(records, false).data.facts.map((item) => item.id)).toEqual(["one"]);
    expect(memoryExport(records, true, ["two", "three"]).data.facts.map((item) => item.id)).toEqual(["two"]);
    const { data, markdown } = memoryExport(records, false);
    expect(markdown).toContain("```text\n<script>unsafe</script>\n```");
    const response = downloadData("zip", "akis-hafiza", data, markdown);
    const bytes = Buffer.from(await response.arrayBuffer());
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(["akis-hafiza.json", "akis-hafiza.md"]);
    expect(JSON.parse(await readPortableMemory(bytes, "akis-hafiza.zip"))).toEqual(data);
    await expect(readPortableMemory(Buffer.from(zipSync({ "wrong.json": strToU8("{}") })), "wrong.zip")).rejects.toThrow(/bulunamadı/);
  });
});
