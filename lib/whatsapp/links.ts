import { DateTime } from "luxon";

export type WhatsAppDateRange = "today" | "24h" | "7d" | "all";
export type WhatsAppImportance = "high" | "medium" | "normal";
export type WhatsAppPlatform = "github" | "x" | "youtube" | "instagram" | "article" | "web";

export type ExtractedWhatsAppLink = {
  id: string;
  url: string;
  canonicalUrl: string;
  hostname: string;
  title: string;
  summary: string;
  platform: WhatsAppPlatform;
  suggestedKind: "capture" | "opportunity";
  importance: WhatsAppImportance;
  importanceScore: number;
  sender: string | null;
  senders: string[];
  sentAt: string | null;
  shareCount: number;
  tags: string[];
  alreadySaved?: boolean;
};

export type ParsedWhatsAppResult = {
  totalMessages: number;
  matchedMessages: number;
  totalUrls: number;
  items: ExtractedWhatsAppLink[];
  summary: string;
};

type ParsedMessage = {
  sentAt: DateTime | null;
  sender: string | null;
  text: string;
};

const INVISIBLE_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

// Matches iOS: [22.12.2026 14:35:10] Sender: body  OR  [12/22/26, 2:35:10 PM] Sender: body
const IOS_LINE =
  /^\[(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\]\s+([^:]{1,90}):\s*(.*)$/;

// Matches Android: 22.12.2026 14:35 - Sender: body  OR  12/22/26, 2:35 PM - Sender: body
const ANDROID_LINE =
  /^(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\s+[-–]\s+([^:]{1,90}):\s*(.*)$/;

// System notices without a sender colon (ignored when starting new lines)
const SYSTEM_LINE =
  /^(?:\[?\d{1,2}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?\]?\s*(?:[-–]\s+)?)/;

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "igsh",
  "igshid",
  "si",
  "s",
  "t",
  "ref",
  "ref_src",
  "ref_url",
  "feature",
  "mc_cid",
  "mc_eid",
  "yclid",
]);

const OPPORTUNITY_SIGNALS = [
  "burs",
  "hibe",
  "fon",
  "destek programı",
  "hackathon",
  "yarışma",
  "yarisma",
  "başvuru",
  "basvuru",
  "fellowship",
  "scholarship",
  "grant",
  "accelerator",
  "hızlandırma",
  "hizlandirma",
  "kuluçka",
  "kulucka",
  "incubation",
  "erasmus",
  "tübitak",
  "tubitak",
  "kosgeb",
  "teknokent",
  "technopark",
  "staj",
  "internship",
  "son başvuru",
  "son tarih",
  "deadline",
  "call for",
  "open call",
  "açık çağrı",
  "acik cagri",
  "ödül",
  "odul",
  "bootcamp",
  "fellows",
];

const HIGH_IMPORTANCE_SIGNALS = [
  "önemli",
  "onemli",
  "kaçırmayın",
  "kacirmayin",
  "kaçırma",
  "son gün",
  "son gun",
  "acil",
  "mutlaka",
  "kesinlikle",
  "harika",
  "efsane",
  "tavsiye",
  "değerli",
  "degerli",
  "fırsat",
  "firsat",
  "burs",
  "hibe",
  "hackathon",
  "grant",
  "fellowship",
  "scholarship",
  "deadline",
  "must read",
  "important",
];

const ARTICLE_EXTENSIONS = /\.(?:pdf|epub|pptx?|docx?)(?:$|\?)/i;
const ARTICLE_HOSTS = [
  "medium.com",
  "substack.com",
  "arxiv.org",
  "notion.site",
  "dev.to",
  "docs.google.com",
  "mirror.xyz",
  "blog.",
];

function safeZone(timezone?: string) {
  if (!timezone) return "Europe/Istanbul";
  const dt = DateTime.now().setZone(timezone);
  return dt.isValid ? timezone : "Europe/Istanbul";
}

function parseWhatsAppTimestamp(dateRaw: string, timeRaw: string, zone: string): DateTime | null {
  const sep = dateRaw.includes(".") ? "." : dateRaw.includes("/") ? "/" : "-";
  const parts = dateRaw.split(sep).map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  let day: number;
  let month: number;
  let year: number;

  if (parts[0] > 1900) {
    [year, month, day] = parts;
  } else {
    const [a, b, c] = parts;
    year = c < 100 ? 2000 + c : c;
    // Dotted dates (Turkish/EU) are always DD.MM.YYYY; slash dates default to DD/MM unless second > 12.
    if (sep === ".") {
      day = a;
      month = b;
    } else if (a > 12) {
      day = a;
      month = b;
    } else if (b > 12) {
      month = a;
      day = b;
    } else {
      day = a;
      month = b;
    }
  }

  const timeMatch = timeRaw.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([APap][Mm]))?$/);
  if (!timeMatch) return null;
  let hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);
  const second = timeMatch[3] ? Number.parseInt(timeMatch[3], 10) : 0;
  const meridiem = timeMatch[4]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;

  const dt = DateTime.fromObject({ year, month, day, hour, minute, second }, { zone });
  return dt.isValid ? dt : null;
}

function parseMessages(raw: string, zone: string): ParsedMessage[] {
  const cleaned = raw.replace(/\r\n?/g, "\n").replace(INVISIBLE_MARKS, "");
  const lines = cleaned.split("\n");
  const messages: ParsedMessage[] = [];
  let current: ParsedMessage | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(IOS_LINE) ?? line.match(ANDROID_LINE);
    if (match) {
      const [, datePart, timePart, senderRaw, body] = match;
      const sentAt = parseWhatsAppTimestamp(datePart, timePart, zone);
      const sender = senderRaw.trim().slice(0, 80) || null;
      current = { sentAt, sender, text: body.trim() };
      messages.push(current);
      continue;
    }

    // Ignore WhatsApp system lines like "Messages and calls are end-to-end encrypted..."
    if (SYSTEM_LINE.test(line) && !URL_REGEX.test(line)) {
      current = null;
      continue;
    }

    if (current) {
      current.text = current.text ? `${current.text}\n${line}` : line;
    } else {
      // Raw pasted text without timestamps (e.g., copied message snippets or link list)
      current = { sentAt: null, sender: null, text: line };
      messages.push(current);
    }
  }

  return messages;
}

export function canonicalizeUrl(rawUrl: string): { url: string; canonicalUrl: string; hostname: string } | null {
  let trimmed = rawUrl.trim();
  // Strip trailing punctuation often glued to URLs in chat messages
  while (/[.,;:!?)}\]'">»”’]$/.test(trimmed)) {
    const last = trimmed[trimmed.length - 1];
    if (last === ")" && (trimmed.match(/\(/g)?.length ?? 0) >= (trimmed.match(/\)/g)?.length ?? 0)) {
      break;
    }
    trimmed = trimmed.slice(0, -1);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".") || host === "localhost") return null;

  const clean = new URL(parsed.toString());
  clean.hash = "";
  const toDelete: string[] = [];
  for (const key of clean.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) clean.searchParams.delete(key);

  const normalizedPath = clean.pathname.length > 1 ? clean.pathname.replace(/\/+$/, "") : clean.pathname;
  clean.pathname = normalizedPath;
  const canonicalUrl = `${clean.protocol}//${host}${clean.pathname}${clean.search}`;
  return {
    url: clean.toString(),
    canonicalUrl,
    hostname: host.replace(/^www\./, ""),
  };
}

export function detectPlatform(hostname: string, url: string): WhatsAppPlatform {
  const h = hostname.toLowerCase();
  if (h === "github.com" || h.endsWith(".github.com") || h === "gist.github.com") return "github";
  if (h === "x.com" || h === "twitter.com" || h.endsWith(".x.com") || h.endsWith(".twitter.com")) return "x";
  if (h === "youtube.com" || h === "youtu.be" || h === "m.youtube.com") return "youtube";
  if (h === "instagram.com" || h === "instagr.am") return "instagram";
  if (ARTICLE_EXTENSIONS.test(url) || ARTICLE_HOSTS.some((item) => h === item || h.includes(item))) {
    return "article";
  }
  return "web";
}

function deriveTitle(contextText: string, url: string, hostname: string): string {
  const withoutUrls = contextText
    .replace(URL_REGEX, " ")
    .replace(/\s+/g, " ")
    .replace(/^[-–—:•*]+\s*/, "")
    .trim();

  if (withoutUrls.length >= 6) {
    const firstSentence = withoutUrls.split(/(?<=[.!?])\s+|\n/)[0]?.trim() ?? withoutUrls;
    const candidate = firstSentence.length >= 6 ? firstSentence : withoutUrls;
    return candidate.length > 110 ? `${candidate.slice(0, 107).trimEnd()}…` : candidate;
  }

  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (hostname === "github.com" && segments.length >= 2) {
      return `${segments[0]}/${segments[1]}`;
    }
    const slug = segments.at(-1);
    if (slug && slug.length > 2 && !/^\d+$/.test(slug)) {
      const readable = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
      if (readable.length >= 4) {
        return `${hostname} — ${readable.slice(0, 80)}`;
      }
    }
  } catch {
    /* fallback below */
  }

  return hostname;
}

function classifyContext(text: string, url: string, hostname: string, shareCount: number) {
  const lower = `${text} ${url}`.toLocaleLowerCase("tr");
  const isOpportunity = OPPORTUNITY_SIGNALS.some((signal) => lower.includes(signal));

  let score = 1;
  if (isOpportunity) score += 3;
  if (shareCount >= 2) score += 2;
  if (hostname === "github.com") score += 1;

  for (const signal of HIGH_IMPORTANCE_SIGNALS) {
    if (lower.includes(signal)) {
      score += 2;
      break;
    }
  }
  if (text.replace(URL_REGEX, "").trim().length >= 35) {
    score += 1;
  }

  const importance: WhatsAppImportance = score >= 5 ? "high" : score >= 3 ? "medium" : "normal";
  return {
    suggestedKind: isOpportunity ? ("opportunity" as const) : ("capture" as const),
    importance,
    importanceScore: score,
  };
}

function withinRange(sentAt: DateTime | null, range: WhatsAppDateRange, now: DateTime): boolean {
  if (range === "all" || !sentAt) return true;
  if (range === "today") {
    return sentAt.hasSame(now, "day");
  }
  if (range === "24h") {
    return now.diff(sentAt, "hours").hours <= 24.5 && sentAt.toMillis() <= now.toMillis() + 60_000;
  }
  if (range === "7d") {
    return now.diff(sentAt, "days").days <= 7.2 && sentAt.toMillis() <= now.toMillis() + 60_000;
  }
  return true;
}

export function buildLocalDailySummary(
  items: ExtractedWhatsAppLink[],
  groupName: string,
  range: WhatsAppDateRange
): string {
  if (items.length === 0) {
    return "Seçilen aralıkta ayıklanabilir geçerli bağlantı bulunamadı.";
  }

  const rangeLabel =
    range === "today"
      ? "Bugün"
      : range === "24h"
        ? "Son 24 saat"
        : range === "7d"
          ? "Son 7 gün"
          : "Tüm dışa aktarım";

  const opportunities = items.filter((item) => item.suggestedKind === "opportunity");
  const highPriority = items.filter((item) => item.importance === "high");
  const platformCounts = new Map<string, number>();
  for (const item of items) {
    platformCounts.set(item.platform, (platformCounts.get(item.platform) ?? 0) + 1);
  }
  const platformSummary = [...platformCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${key.toUpperCase()} (${count})`)
    .join(", ");

  const lines: string[] = [
    `${groupName} · ${rangeLabel}: ${items.length} benzersiz bağlantı ayıklandı (${opportunities.length} fırsat adayı, ${highPriority.length} yüksek öncelikli).`,
    `Dağılım: ${platformSummary}.`,
  ];

  const featured = items.slice(0, 5);
  if (featured.length > 0) {
    lines.push("");
    lines.push("Öne çıkanlar:");
    for (const item of featured) {
      const badge = item.suggestedKind === "opportunity" ? "[Fırsat]" : item.importance === "high" ? "[Önemli]" : "[Kaynak]";
      lines.push(`- ${badge} ${item.title} (${item.hostname}) — ${item.url}`);
    }
  }

  return lines.join("\n");
}

export function extractWhatsAppLinks(
  rawText: string,
  options: {
    range?: WhatsAppDateRange;
    timezone?: string;
    groupName?: string;
    now?: DateTime;
  } = {}
): ParsedWhatsAppResult {
  const zone = safeZone(options.timezone);
  const range = options.range ?? "today";
  const groupName = options.groupName?.trim() || "WhatsApp Topluluğu";
  const now = (options.now ?? DateTime.now()).setZone(zone);

  const messages = parseMessages(rawText, zone);
  const matched = messages.filter((msg) => withinRange(msg.sentAt, range, now));

  type Bucket = {
    url: string;
    canonicalUrl: string;
    hostname: string;
    platform: WhatsAppPlatform;
    contexts: string[];
    senders: Set<string>;
    latestSentAt: DateTime | null;
    shareCount: number;
  };

  const buckets = new Map<string, Bucket>();
  let totalUrls = 0;

  for (const msg of matched) {
    const found = msg.text.match(URL_REGEX);
    if (!found) continue;

    for (const rawUrl of found) {
      const normalized = canonicalizeUrl(rawUrl);
      if (!normalized) continue;
      // Skip bare chat.whatsapp.com invite links unless explicitly relevant? Keep them out only if noise; actually skip whatsapp.com/download noise.
      if (normalized.hostname === "whatsapp.com" || normalized.hostname === "wa.me") continue;

      totalUrls += 1;
      const key = normalized.canonicalUrl.toLowerCase();
      const existing = buckets.get(key);
      if (existing) {
        existing.shareCount += 1;
        if (msg.sender) existing.senders.add(msg.sender);
        if (msg.text && existing.contexts.length < 3) existing.contexts.push(msg.text);
        if (msg.sentAt && (!existing.latestSentAt || msg.sentAt > existing.latestSentAt)) {
          existing.latestSentAt = msg.sentAt;
        }
      } else {
        const senders = new Set<string>();
        if (msg.sender) senders.add(msg.sender);
        buckets.set(key, {
          url: normalized.url,
          canonicalUrl: normalized.canonicalUrl,
          hostname: normalized.hostname,
          platform: detectPlatform(normalized.hostname, normalized.url),
          contexts: [msg.text],
          senders,
          latestSentAt: msg.sentAt,
          shareCount: 1,
        });
      }
    }
  }

  const groupTag = groupName
    .toLocaleLowerCase("tr")
    .replace(/[^a-z0-9ğüşıöç]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);

  const items: ExtractedWhatsAppLink[] = [];
  let idx = 0;

  for (const bucket of buckets.values()) {
    const combinedContext = bucket.contexts.join(" · ");
    const title = deriveTitle(bucket.contexts[0] ?? "", bucket.url, bucket.hostname);
    const cleanedNote = combinedContext
      .replace(URL_REGEX, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 420);

    const classification = classifyContext(
      combinedContext,
      bucket.url,
      bucket.hostname,
      bucket.shareCount
    );
    const senders = [...bucket.senders];
    const tags = ["whatsapp", ...(groupTag ? [groupTag] : []), bucket.platform];
    if (classification.suggestedKind === "opportunity") tags.push("fırsat");

    items.push({
      id: `wa-${++idx}`,
      url: bucket.url,
      canonicalUrl: bucket.canonicalUrl,
      hostname: bucket.hostname,
      title,
      summary:
        cleanedNote ||
        `${groupName} sohbetinden ayıklandı${senders.length ? ` (${senders.join(", ")})` : ""}.`,
      platform: bucket.platform,
      suggestedKind: classification.suggestedKind,
      importance: classification.importance,
      importanceScore: classification.importanceScore,
      sender: senders[0] ?? null,
      senders,
      sentAt: bucket.latestSentAt ? bucket.latestSentAt.toUTC().toISO() : null,
      shareCount: bucket.shareCount,
      tags: [...new Set(tags)],
    });
  }

  items.sort((a, b) => {
    if (b.importanceScore !== a.importanceScore) return b.importanceScore - a.importanceScore;
    if (b.shareCount !== a.shareCount) return b.shareCount - a.shareCount;
    return Date.parse(b.sentAt ?? "0") - Date.parse(a.sentAt ?? "0");
  });

  return {
    totalMessages: messages.length,
    matchedMessages: matched.length,
    totalUrls,
    items: items.slice(0, 120),
    summary: buildLocalDailySummary(items, groupName, range),
  };
}
