"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Asterisk, ChevronRight, MessageCircle, Sparkle, Upload } from "lucide-react";
import { Card } from "@/components/glass/card";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";
import { providerLabels } from "@/lib/archive/types";

const sources = [
  { id: "chatgpt", icon: MessageCircle },
  { id: "claude", icon: Asterisk },
  { id: "gemini", icon: Sparkle },
] as const;

type SourceId = (typeof sources)[number]["id"];
type SourceCount = { count: number; more: boolean } | null;

export function ApplicationArchiveOverview() {
  const [counts, setCounts] = useState<Partial<Record<SourceId, SourceCount>>>({});

  useEffect(() => {
    const controller = new AbortController();
    for (const { id } of sources) {
      void fetch("/api/archive/threads?provider=" + id, { signal: controller.signal })
        .then(async response => {
          if (!response.ok) throw new Error("Arşiv yüklenemedi");
          const { threads, next }: { threads: unknown[]; next: number | null } = await response.json();
          return { count: threads.length, more: next !== null };
        })
        .then(count => {
          if (!controller.signal.aborted) setCounts(current => ({ ...current, [id]: count }));
        })
        .catch(() => {
          if (!controller.signal.aborted) setCounts(current => ({ ...current, [id]: null }));
        });
    }
    return () => controller.abort();
  }, []);

  return (
    <Card asChild className="wog-archive-overview">
      <section aria-labelledby="wog-applications-archive-title">
        <header className="wog-archive-overview-heading">
          <h2 id="wog-applications-archive-title">Sohbet arşivi</h2>
          <WogLiquidLens
            tone="capsule"
            interactive
            borderRadius="999px"
            refraction={1.4}
            bevel={0.28}
            frost={2.5}
            edgeHighlight={1}
            className="wog-archive-overview-import-lens"
          >
            <Link href="/archive?import=1#archive-import" className="wog-archive-overview-import">
              <Upload size={18} strokeWidth={1.7} />Arşiv içe aktar
            </Link>
          </WogLiquidLens>
        </header>
        <ul className="wog-archive-overview-list">
          {sources.map(({ id, icon: Icon }) => {
            const value = counts[id];
            return (
              <li key={id}>
                <Link href={"/archive?provider=" + id}>
                  <Icon size={25} strokeWidth={1.6} aria-hidden />
                  <span>{providerLabels[id]}</span>
                  <small>{value ? `${value.count}${value.more ? "+" : ""} sohbet` : value === null ? "Sayı alınamadı" : " "}</small>
                  <ChevronRight size={19} strokeWidth={1.65} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
