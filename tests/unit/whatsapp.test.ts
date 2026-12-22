import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { canonicalizeUrl, extractWhatsAppLinks } from "@/lib/whatsapp/links";

describe("WhatsApp community link extractor", () => {
  it("parses iOS and Android Turkish exports, filters by today, deduplicates tracking params, and scores opportunities", () => {
    const sample = [
      "\u200E[22.12.2026 09:15:10] Ali: TÜBİTAK yeni burs programı açılmış kaçırmayın https://tubitak.gov.tr/burs-2026?utm_source=whatsapp&fbclid=123",
      "22.12.2026 11:40 - Zeynep: Aynı burs linkini tekrar atıyorum https://tubitak.gov.tr/burs-2026/",
      "22.12.2026 14:05 - Can: Harika açık kaynak araç https://github.com/vercel/next.js?ref=share.",
      "20.12.2026 18:00 - Eski Mesaj: İki gün önceki video https://youtu.be/dQw4w9WgXcQ",
    ].join("\n");

    const now = DateTime.fromISO("2026-12-22T18:00:00", { zone: "Europe/Istanbul" });
    const todayOnly = extractWhatsAppLinks(sample, {
      range: "today",
      timezone: "Europe/Istanbul",
      groupName: "Link Grubu",
      now,
    });

    expect(todayOnly.items).toHaveLength(2);
    expect(todayOnly.items[0].hostname).toBe("tubitak.gov.tr");
    expect(todayOnly.items[0].suggestedKind).toBe("opportunity");
    expect(todayOnly.items[0].importance).toBe("high");
    expect(todayOnly.items[0].shareCount).toBe(2);
    expect(todayOnly.items[0].senders).toEqual(["Ali", "Zeynep"]);

    expect(todayOnly.items[1].platform).toBe("github");
    expect(todayOnly.items[1].suggestedKind).toBe("capture");
    expect(todayOnly.summary).toContain("Link Grubu");

    const allDays = extractWhatsAppLinks(sample, {
      range: "all",
      timezone: "Europe/Istanbul",
      groupName: "Link Grubu",
      now,
    });
    expect(allDays.items).toHaveLength(3);
    expect(allDays.items.some((item) => item.platform === "youtube")).toBe(true);
  });

  it("rejects unsafe or non-http URLs and strips tracking query parameters", () => {
    expect(canonicalizeUrl("javascript:alert(1)")).toBeNull();
    expect(canonicalizeUrl("http://localhost:3000/secret")).toBeNull();
    const clean = canonicalizeUrl("https://www.Example.com/post/?utm_campaign=x&id=42).");
    expect(clean?.canonicalUrl).toBe("https://www.example.com/post?id=42");
    expect(clean?.hostname).toBe("example.com");
  });

  it("extracts raw pasted messages without timestamps cleanly", () => {
    const raw = "Bugünün önerisi: https://x.com/nextjs/status/123456 ve https://arxiv.org/abs/2501.00001";
    const result = extractWhatsAppLinks(raw, { range: "today" });
    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.platform).sort()).toEqual(["article", "x"]);
  });
});
