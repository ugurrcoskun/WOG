import { crc32 } from "node:zlib";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import { ImportError, normalizeFile } from "./normalize";
import { maxUploadBytes, type ArchiveProvider, type NormalizedThread } from "./types";

const maxEntries = 600;
const maxTotalExpanded = 48 * 1024 * 1024;
const maxExpandedEntry = 20 * 1024 * 1024;
const zipRatio = 250;
const maxStagingBytes = 64 * 1024 * 1024;

function openZip(buffer: Buffer): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true, autoClose: false, strictFileNames: true, validateEntrySizes: true }, (error, file) => {
      if (error) reject(error);
      else resolve(file);
    });
  });
}

function nextEntry(zip: ZipFile): Promise<Entry | null> {
  return new Promise((resolve, reject) => {
    function remove() {
      zip.off("entry", entry);
      zip.off("end", end);
      zip.off("error", error);
    }
    function entry(value: Entry) {
      remove();
      resolve(value);
    }
    function end() {
      remove();
      resolve(null);
    }
    function error(cause: Error) {
      remove();
      reject(cause);
    }
    zip.once("entry", entry);
    zip.once("end", end);
    zip.once("error", error);
    zip.readEntry();
  });
}

function openEntry(zip: ZipFile, entry: Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (error, stream) => {
      if (error) reject(error);
      else resolve(stream);
    });
  });
}

async function readEntry(zip: ZipFile, entry: Entry): Promise<Buffer> {
  const stream = await openEntry(zip, entry);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const segment = Buffer.from(chunk);
    size += segment.byteLength;
    if (size > entry.uncompressedSize || size > maxExpandedEntry) {
      throw new ImportError("ZIP dosyası açıldığında boyut sınırını aşıyor.");
    }
    chunks.push(segment);
  }
  if (size !== entry.uncompressedSize) throw new ImportError("ZIP dosyasındaki bir girdinin boyutu geçersiz.");
  const data = Buffer.concat(chunks, size);
  if (crc32(data) !== entry.crc32) throw new ImportError("ZIP dosyasındaki bir girdinin bütünlüğü doğrulanamadı.");
  return data;
}

function allowedZipEntry(name: string, provider: ArchiveProvider, hasStructured: boolean) {
  const lower = name.toLowerCase();
  const filename = lower.split("/").at(-1) ?? "";
  if (lower.startsWith("__macosx/") || filename.startsWith(".")) return false;
  if (provider === "chatgpt") return /^conversations(?:[-_]?\d+)?\.json$/.test(filename);
  if (provider === "claude") return /^(?:conversations|chat_conversations)(?:[-_]?\d+)?\.json$/.test(filename);
  if (provider === "gemini") {
    const activity = lower.includes("gemini") && /^my[ _-]?activity(?:[-_]?\d+)?\.(?:json|html?)$/.test(filename);
    return activity && (!hasStructured || filename.endsWith(".json"));
  }
  return /\.(?:json|txt|md|html?)$/.test(filename);
}

function decode(data: Uint8Array) {
  try {
    const value = new TextDecoder("utf-8", { fatal: true }).decode(data);
    if (value.includes("\0")) throw new Error();
    return value;
  } catch {
    throw new ImportError("Metin dosyası UTF-8 biçiminde olmalıdır.");
  }
}

async function withSafeZip<T>(data: Buffer, consume: (entries: Entry[], read: (entry: Entry) => Promise<Buffer>) => Promise<T>) {
  let zip: ZipFile | undefined;
  try {
    const archive = await openZip(data);
    zip = archive;
    if (archive.entryCount > maxEntries) throw new ImportError("ZIP dosyası en fazla 600 girdi içerebilir.");
    const entries: Entry[] = [];
    const names = new Set<string>();
    let expanded = 0;
    while (true) {
      const entry = await nextEntry(archive);
      if (!entry) break;
      const name = entry.fileName;
      const path = name.endsWith("/") ? name.slice(0, -1) : name;
      const normalizedName = path.normalize("NFC").toLowerCase();
      const kind = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (!path || path.length > 400 || /[\\:\u0000-\u001F\u007F]/.test(path) || path.split("/").some((part) => !part || part === "." || part === "..") ||
          names.has(normalizedName) || (kind !== 0 && kind !== 0x4000 && kind !== 0x8000) || entry.isEncrypted()) {
        throw new ImportError("ZIP içinde geçersiz yol, tekrar eden dosya, özel dosya veya şifreli girdi var.");
      }
      names.add(normalizedName);
      expanded += entry.uncompressedSize;
      if (expanded > maxTotalExpanded || entry.uncompressedSize > maxExpandedEntry ||
          entry.uncompressedSize > Math.max(4096, entry.compressedSize * zipRatio)) {
        throw new ImportError("ZIP dosyası açıldığında boyut veya sıkıştırma sınırını aşıyor.");
      }
      if (!name.endsWith("/")) entries.push(entry);
    }

    return await consume(entries, (entry) => readEntry(archive, entry));
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError("ZIP açılamadı veya dosyanın yapısı güvenli değil.");
  } finally {
    zip?.close();
  }
}

async function readZip(data: Buffer, provider: ArchiveProvider) {
  return withSafeZip(data, async (entries, read) => {
    const hasStructured = provider === "gemini" && entries.some((entry) => entry.fileName.toLowerCase().endsWith(".json") && allowedZipEntry(entry.fileName, provider, false));
    const warnings: string[] = [];
    const threads: NormalizedThread[] = [];
    let bytes = 0;
    let skipped = 0;
    for (const entry of entries) {
      if (!allowedZipEntry(entry.fileName, provider, hasStructured)) {
        skipped += 1;
        continue;
      }
      const content = decode(await read(entry));
      let entryResult;
      try {
        entryResult = normalizeFile(content, entry.fileName, provider);
      } catch (error) {
        if (!(error instanceof ImportError)) throw error;
        if (warnings.length < 20) warnings.push(entry.fileName + " — " + error.message);
        skipped += 1;
        continue;
      }
      for (const thread of entryResult.threads) {
        bytes += Buffer.byteLength(JSON.stringify(thread));
        threads.push(thread);
        if (threads.length > 2000 || bytes > maxStagingBytes) {
          throw new ImportError("ZIP içindeki sohbetler aktarım sınırını aşıyor. Daha küçük dosyalara bölün.");
        }
      }
      if (warnings.length < 20) warnings.push(...entryResult.warnings.map((warning) => entry.fileName + " — " + warning).slice(0, 20 - warnings.length));
    }
    if (skipped) warnings.push(skipped + " dosya atlandı. Hesap verileri, ekler ve iç içe arşivler sohbet olarak alınmaz.");
    return { threads, warnings };
  });
}

export async function readPortableMemory(data: Buffer, filename: string) {
  if (!data.byteLength || data.byteLength > maxUploadBytes) throw new ImportError("Boş olmayan, en fazla 4 MiB bir dosya seçin.");
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) return decode(data);
  if (!lower.endsWith(".zip")) throw new ImportError("Akış hafıza dışa aktarımından bir JSON veya ZIP dosyası seçin.");
  return withSafeZip(data, async (entries, read) => {
    const source = entries.find((entry) => entry.fileName === "akis-hafiza.json");
    if (!source) throw new ImportError("ZIP dosyasında Akış hafıza verisi bulunamadı.");
    if (source.uncompressedSize > maxUploadBytes) throw new ImportError("Hafıza verisi 4 MiB sınırını aşıyor.");
    return decode(await read(source));
  });
}

export async function readWhatsAppExport(data: Buffer, filename: string) {
  if (!data.byteLength || data.byteLength > maxUploadBytes) {
    throw new ImportError("Boş olmayan, en fazla 4 MiB bir WhatsApp dışa aktarım dosyası seçin.");
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith(".txt")) return decode(data);
  if (!lower.endsWith(".zip")) {
    throw new ImportError("WhatsApp dışa aktarımından .txt veya .zip dosyası seçin.");
  }
  return withSafeZip(data, async (entries, read) => {
    const txtEntries = entries.filter((entry) => {
      const name = entry.fileName.toLowerCase();
      const base = name.split("/").at(-1) ?? "";
      return !name.startsWith("__macosx/") && !base.startsWith(".") && base.endsWith(".txt");
    });
    if (!txtEntries.length) {
      throw new ImportError("ZIP dosyasında WhatsApp sohbet metni (.txt) bulunamadı.");
    }
    // Prefer _chat.txt or largest text transcript
    const preferred =
      txtEntries.find((entry) => entry.fileName.toLowerCase().endsWith("_chat.txt")) ??
      txtEntries.sort((a, b) => b.uncompressedSize - a.uncompressedSize)[0];
    if (preferred.uncompressedSize > maxUploadBytes * 4) {
      throw new ImportError("Sohbet metni boyut sınırını aşıyor.");
    }
    return decode(await read(preferred));
  });
}

export async function readImport(data: Buffer, filename: string, provider: ArchiveProvider) {
  if (!data.byteLength || data.byteLength > maxUploadBytes) throw new ImportError("Boş olmayan, en fazla 4 MiB bir dosya seçin.");
  const extension = filename.split(".").at(-1)?.toLowerCase();
  if (!extension || !["zip", "json", "md", "txt", "html", "htm"].includes(extension)) {
    throw new ImportError("ZIP, JSON, Markdown, TXT veya HTML dosyası seçin.");
  }
  const result = extension === "zip" ? await readZip(data, provider) : normalizeFile(decode(data), filename, provider);
  if (!result.threads.length) {
    throw new ImportError("Seçilen sağlayıcıya uygun sohbet bulunamadı. Dışa aktarımın desteklenen sohbet dosyasını seçin." +
      (result.warnings[0] ? " " + result.warnings[0] : ""));
  }
  return result;
}
