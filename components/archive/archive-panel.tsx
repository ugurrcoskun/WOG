"use client";

import { ArrowDownToLine, Asterisk, ChevronRight, FileArchive, FileUp, MessageCircle, Pause, Search, Sparkle, Upload } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/glass/button";
import { Card } from "@/components/glass/card";
import { Item } from "@/components/glass/item";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ArchivedMessage, ArchiveProvider, ArchiveThread, ImportBatch, ThreadSummary } from "@/lib/archive/types";
import { providers, providerLabels } from "@/lib/archive/types";
import { dateLabel, messageFor, mutation, requestData } from "./client";
import styles from "./archive-panel.module.css";

type Detail = Omit<ArchiveThread, "original" | "messages"> & { messages: Omit<ArchivedMessage, "raw">[] };
type Filters = { q: string; provider: string; account: string };
const emptyFilters: Filters = { q: "", provider: "", account: "" };
const sourceOptions = [
  { provider: "chatgpt", icon: MessageCircle },
  { provider: "claude", icon: Asterisk },
  { provider: "gemini", icon: Sparkle },
] as const;
const fileSizeFormatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

function readableFileSize(size: number) {
  if (size >= 1024 * 1024) return fileSizeFormatter.format(size / (1024 * 1024)) + " MiB";
  return size >= 1024 ? fileSizeFormatter.format(size / 1024) + " KiB" : size + " B";
}

const formatHelp: Record<ArchiveProvider, ReactNode> = {
  chatgpt: <>ChatGPT dışa aktarım ZIP’i veya conversations.json. Alternatif yanıt dalları sohbet ayrıntısında yer alır.</>,
  claude: <>Claude dışa aktarım ZIP’i veya chat_messages alanı içeren conversations.json. Ayrı ZIP parçalarını sırayla yükleyin.</>,
  gemini: <>Google Takeout’ta Etkinliğim → Gemini Apps’i seçin. MyActivity.json ve tanınan HTML kayıtları kullanılabilir. Etkinlik dosyası tam sohbeti içermeyebilir.</>,
  generic: <>TXT, Markdown veya HTML düz metin olarak alınır. JSON bir başlık ve messages dizisi içerebilir. Bu biçimler ZIP’te de yüklenebilir.</>,
};

const statusLabels: Record<ImportBatch["status"], string> = {
  staging: "Dosyalar hazırlanıyor", ready: "Onay bekliyor", processing: "Devam edebilir", complete: "Tamamlandı", cancelled: "İptal edildi",
};
const roles: Record<string, string> = { user: "Kullanıcı", assistant: "Asistan", system: "Sistem", tool: "Araç", unknown: "Metin" };

function filteredQuery(filters: Filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
  return params;
}

function exportLink(format: "json" | "md" | "zip", filters: Filters, selected?: string) {
  const query = filteredQuery(filters);
  query.delete("q");
  query.set("scope", "archive");
  query.set("format", format);
  if (selected) query.set("selected", selected);
  return "/api/export?" + query;
}

function ThreadMessage({ message, position, thread }: { message: Detail["messages"][number]; position: number; thread: string }) {
  const { role, text, time } = message;
  const body = (
    <>
      {text ? <p>{text}</p> : <p className={styles.muted}>Bu mesajda görüntülenebilir metin bulunmuyor.</p>}
      {text.trim() && <Link className={styles.action} href={"/memory?thread=" + thread + "&message=" + position}>Hafızaya kaynak ekle</Link>}
    </>
  );
  const label = <strong>{roles[role] ?? role}{time ? " · " + dateLabel(time) : ""}</strong>;
  return message.branch ? (
    <Item asChild>
      <details className={styles.message} id={"message-" + position} data-role={role}>
        <summary>{label} <span className={styles.muted}>Alternatif dal</span></summary>
        {body}
      </details>
    </Item>
  ) : (
    <Item asChild>
      <article className={styles.message} id={"message-" + position} data-role={role}>{label}{body}</article>
    </Item>
  );
}

export default function ArchivePanel({ demo }: { demo: boolean }) {
  const searchParams = useSearchParams();
  const linkedProvider = providers.find((value) => value === searchParams.get("provider"));
  const initialFilters = linkedProvider ? { ...emptyFilters, provider: linkedProvider } : emptyFilters;
  const openImport = searchParams.get("import") === "1";
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const [provider, setProvider] = useState<ArchiveProvider>(linkedProvider ?? "chatgpt");
  const [file, setFile] = useState<File | null>(null);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [activeDetail, setActiveDetail] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, reload] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const processRef = useRef<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (openImport || window.location.hash === "#archive-import") {
      importRef.current?.scrollIntoView({ block: "start" });
    }
  }, [openImport]);

  useEffect(() => {
    const controller = new AbortController();
    const linked = new URLSearchParams(window.location.search).get("thread");
    requestData<{ batches: ImportBatch[] }>("/api/archive/imports", { signal: controller.signal })
      .then((result) => {
        setBatches(result.batches);
        if (linked && /^[0-9a-f-]{36}$/i.test(linked)) setActiveDetail(linked);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    return () => {
      controller.abort();
      processRef.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = filteredQuery(applied);
    requestData<{ threads: ThreadSummary[]; next: number | null }>("/api/archive/threads?" + params, { signal: controller.signal })
      .then((result) => {
        setThreads(result.threads);
        setOffset(result.next);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(messageFor(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applied, revision]);

  useEffect(() => {
    if (!activeDetail) return;
    const controller = new AbortController();
    requestData<{ thread: Detail }>("/api/archive/threads/" + activeDetail, { signal: controller.signal })
      .then(({ thread }) => {
        setDetail(thread);
        const hash = window.location.hash;
        requestAnimationFrame(() => {
          const target = /^#message-\d+$/.test(hash) ? document.getElementById(hash.slice(1)) : null;
          if (target instanceof HTMLDetailsElement) target.open = true;
          if (target || window.matchMedia("(max-width: 760px)").matches) {
            (target ?? detailRef.current)?.scrollIntoView({ block: "start" });
          }
        });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(messageFor(cause));
        setActiveDetail(null);
      });
    return () => controller.abort();
  }, [activeDetail]);

  function updateBatch(batch: ImportBatch) {
    setBatches((entries) => entries.some((entry) => entry.id === batch.id)
      ? entries.map((entry) => entry.id === batch.id ? batch : entry)
      : [batch, ...entries]);
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { batch } = await requestData<{ batch: ImportBatch }>("/api/archive/imports", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      updateBatch(batch);
      setMessage(batch.total + " sohbet bulundu. Önizlemeyi kontrol edip aktarımı başlatın.");
      requestAnimationFrame(() => document.getElementById("import-" + batch.id)?.scrollIntoView({ block: "nearest" }));
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  async function process(batch: ImportBatch) {
    if (processRef.current) return;
    setError("");
    setMessage("");
    processRef.current = batch.id;
    setRunning(batch.id);
    try {
      let next = batch;
      while (processRef.current === batch.id && (next.status === "ready" || next.status === "processing")) {
        const result = await requestData<{ batch: ImportBatch }>("/api/archive/imports/" + batch.id, mutation("PATCH", { action: "step" }));
        next = result.batch;
        updateBatch(next);
      }
      if (next.status === "complete") setMessage("Aktarım tamamlandı.");
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      processRef.current = null;
      setRunning(null);
      reload((value) => value + 1);
    }
  }

  function pause() {
    processRef.current = null;
    setMessage("Aktarım duraklatılıyor. Son işlenen sohbetten devam edebilirsiniz.");
  }

  async function cancel(id: string) {
    setError("");
    try {
      const result = await requestData<{ batch: ImportBatch }>("/api/archive/imports/" + id, mutation("PATCH", { action: "cancel" }));
      updateBatch(result.batch);
      reload((value) => value + 1);
    } catch (cause) {
      setError(messageFor(cause));
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      await requestData("/api/archive/imports/" + id, mutation("DELETE", { confirm: true }));
      setBatches((entries) => entries.filter((entry) => entry.id !== id));
      setDeleting(null);
      if (detail?.batch_id === id) {
        setActiveDetail(null);
        setDetail(null);
      }
      reload((value) => value + 1);
      setMessage("Aktarım ve ona ait sohbetler silindi.");
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    if (offset === null) return;
    setBusy(true);
    setError("");
    const query = filteredQuery(applied);
    query.set("offset", String(offset));
    try {
      const next = await requestData<{ threads: ThreadSummary[]; next: number | null }>("/api/archive/threads?" + query);
      setThreads((current) => [...current, ...next.threads.filter((thread) => !current.some((item) => item.id === thread.id))]);
      setOffset(next.next);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  function open(id: string) {
    setError("");
    setDetail(null);
    setActiveDetail(id);
    if (id === activeDetail && detail) setDetail(detail);
    const url = new URL(window.location.href);
    url.searchParams.set("thread", id);
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  }

  async function review(value: "kept" | "archived") {
    if (!detail) return;
    setError("");
    try {
      await requestData("/api/archive/threads/" + detail.id, mutation("PATCH", { review: value }));
      setDetail({ ...detail, review: value });
      reload((current) => current + 1);
    } catch (cause) {
      setError(messageFor(cause));
    }
  }

  function filterByProvider(value: ArchiveProvider) {
    const updated = { ...filters, provider: applied.provider === value ? "" : value };
    setFilters(updated);
    setLoading(true);
    setApplied(updated);
    if (updated.provider && window.matchMedia("(max-width: 760px)").matches) {
      document.getElementById("archive-list-panel")?.scrollIntoView({ block: "start" });
    }
  }

  return (
    <div className={styles.root + " " + styles.stack} data-demo={demo || undefined}>
      {error && <p role="alert" className={styles.warning}>{error}</p>}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      <div className={styles.grid}>
        <div className={styles.stack}>
          <ul className={styles.sourceList} aria-label="Sağlayıcıya göre filtrele">
            {sourceOptions.map(({ provider: value, icon: Icon }) => (
              <li key={value}>
                <Item asChild size="sm">
                  <button className={styles.sourceRow} type="button" aria-pressed={applied.provider === value}
                    aria-controls="archive-list-panel" onClick={() => filterByProvider(value)}>
                    <Icon aria-hidden size={20} />
                    <span>{providerLabels[value]}</span>
                    <ChevronRight aria-hidden size={16} />
                  </button>
                </Item>
              </li>
            ))}
          </ul>

          <section id="archive-import-panel" aria-label="Arşiv içe aktar">
            <form id="archive-import" ref={importRef} className={styles.intake} onSubmit={upload}>
              <div className={styles.filePicker}>
                <WogLiquidLens
                  tone="capsule"
                  interactive
                  borderRadius="999px"
                  refraction={1.45}
                  bevel={0.28}
                  frost={2.5}
                  edgeHighlight={1}
                  className={styles.importCapsuleLens}
                >
                  <label className={styles.importCapsule}>
                    <input type="file" name="file" required accept=".zip,.json,.html,.htm,.md,.txt"
                      aria-label="Arşiv dosyası" aria-describedby="archive-format"
                      onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} />
                    <Upload aria-hidden size={21} />
                    <span>Arşiv içe aktar</span>
                  </label>
                </WogLiquidLens>
              </div>
              {file && (
                <Item asChild size="sm">
                  <p className={styles.fileSelection}>
                    <FileArchive size={19} aria-hidden />
                    <span><strong>{file.name}</strong><small>{readableFileSize(file.size)}</small></span>
                  </p>
                </Item>
              )}
              <Card intensity="subtle" role="group" aria-label="Aktarım bilgileri" className={styles.card + " " + styles.importControls}>
                <div className={styles.twoFields}>
                  <label className={styles.field}>Kaynak
                    <select name="provider" value={provider} onChange={(event) => setProvider(event.target.value as ArchiveProvider)}>
                      {providers.map((value) => <option key={value} value={value}>{providerLabels[value]}</option>)}
                    </select>
                  </label>
                  <label className={styles.field}>Hesap etiketi
                    <input placeholder="Ör. Kişisel" required name="account" maxLength={80} />
                  </label>
                </div>
                <label className={styles.check}><input type="checkbox" name="keep" /> Orijinal dosyayı özel depoda sakla</label>
                <details className={styles.hint}>
                  <summary>Dosya biçimleri</summary>
                  <p id="archive-format" className={styles.muted}>{formatHelp[provider]} En fazla 4 MiB.</p>
                </details>
              </Card>
              <Button variant="glass" type="submit" className={styles.importCapsule + " " + styles.previewAction} disabled={busy}>
                <FileUp size={17} aria-hidden /> {busy ? "İşleniyor…" : "Dosyayı önizle"}
              </Button>
            </form>
          </section>

          {batches.length > 0 && <Card intensity="subtle" role="region" className={styles.card + " " + styles.stack} aria-labelledby="archive-history">
            <h2 id="archive-history" className={styles.headline}>Aktarımlar</h2>
            {batches.map((batch) => (
              <Item key={batch.id} asChild>
                <article id={"import-" + batch.id} className={styles.report} aria-label={batch.filename}>
                  <div><strong>{batch.filename}</strong><p className={styles.muted}>{providerLabels[batch.provider]} · {batch.account} · {statusLabels[batch.status]}</p></div>
                  <progress value={batch.processed} max={batch.total} aria-label={batch.filename + " aktarım ilerlemesi"} />
                  <p className={styles.muted}>{batch.processed}/{batch.total} işlendi · {batch.imported} yeni · {batch.duplicates} tekrar · {batch.conflicts} yeni sürüm</p>
                  {batch.warnings.length > 0 && (
                    <details><summary>Biçim ve atlanan dosyalar</summary><ul>{batch.warnings.map((warning, index) => <li className={styles.muted} key={index}>{warning}</li>)}</ul></details>
                  )}
                  <div className={styles.toolbar}>
                    {running === batch.id ? <Button type="button" variant="glass" onClick={pause}><Pause size={17} aria-hidden /> Duraklat</Button> :
                      (batch.status === "ready" || batch.status === "processing") && (
                        <>
                          <Button type="button" variant="glass" className={styles.primaryAction} disabled={Boolean(running)} onClick={() => process(batch)}>{batch.status === "ready" ? "Aktarımı başlat" : "Devam et"}</Button>
                          <Button type="button" variant="glass" onClick={() => cancel(batch.id)}>Bekleyenleri iptal et</Button>
                        </>
                      )}
                    {batch.raw_path && <Button variant="glass" asChild><a href={"/api/archive/imports/" + batch.id}>Orijinali indir</a></Button>}
                    {batch.processed > 0 && <Button variant="glass" asChild><a href={"/api/export?scope=archive&format=zip&batch=" + batch.id}>Bu aktarımı indir</a></Button>}
                    {["complete", "cancelled", "staging"].includes(batch.status) && (
                      <Button type="button" variant="glass" onClick={() => setDeleting(batch.id)}>Sil</Button>
                    )}
                  </div>
                  {deleting === batch.id && (
                    <div className={styles.confirm}>
                      <p>Bu aktarımın sohbetleri ve saklanan orijinali silinir. Hafıza kayıtlarının bu sohbete ait kaynak bağlantıları kaldırılır.</p>
                      <div className={styles.toolbar}>
                        <Button type="button" variant="destructive" disabled={busy} onClick={() => remove(batch.id)}>Aktarımı ve sohbetleri sil</Button>
                        <Button type="button" variant="glass" onClick={() => setDeleting(null)}>Vazgeç</Button>
                      </div>
                    </div>
                  )}
                </article>
              </Item>
            ))}
          </Card>}
        </div>
        <div className={styles.stack}>
          <Card intensity="subtle" role="region" className={styles.card + " " + styles.stack + " " + styles.results} id="archive-list-panel" aria-labelledby="archive-list-title">
            <div className={styles.sectionHeading}>
              <h2 className={styles.headline} id="archive-list-title">Sohbetler</h2>
              <Button variant="ghost" size="sm" asChild><a href={exportLink("zip", applied)}><ArrowDownToLine size={16} aria-hidden /> Arşiv ZIP</a></Button>
            </div>
            <form className={styles.form} onSubmit={(event) => {
              event.preventDefault();
              setLoading(true);
              setApplied({ ...filters });
            }}>
              <div className={styles.searchLine}>
                <label className={styles.field}>
                  <span className="sr-only">Sohbet ara</span>
                  <input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })}
                    placeholder="Sohbet ara" maxLength={200} type="search" />
                </label>
                <Button variant="ghost" size="icon" type="submit" aria-label="Ara"><Search size={17} aria-hidden /></Button>
              </div>
              <details className={styles.hint}>
                <summary>Filtreler{applied.provider || applied.account ? " · Etkin" : ""}</summary>
                <div className={styles.twoFields}>
                  <label className={styles.field}>Sağlayıcı
                    <select value={filters.provider} onChange={(event) => setFilters({ ...filters, provider: event.target.value })}>
                      <option value="">Tümü</option>
                      {providers.map((value) => <option key={value} value={value}>{providerLabels[value]}</option>)}
                    </select>
                  </label>
                  <label className={styles.field}>Hesap etiketi
                    <input placeholder="Tümü" value={filters.account} onChange={(event) => setFilters({ ...filters, account: event.target.value })} maxLength={80} />
                  </label>
                </div>
                <Button variant="glass" size="sm" type="submit">Filtreleri uygula</Button>
              </details>
            </form>
            {loading ? <p className={styles.muted}>Yükleniyor…</p> : !threads.length ? <p className={styles.muted}>Sohbet bulunamadı.</p> : (
              <ul className={styles.list}>
                {threads.map((thread) => (
                  <li key={thread.id}>
                    <Item asChild size="sm">
                      <button className={styles.row} aria-pressed={thread.id === activeDetail} type="button" onClick={() => open(thread.id)}>
                        <span>
                          <strong>{thread.title}</strong>
                          <small>{providerLabels[thread.provider]} · {thread.account}
                            {thread.review === "archived" ? " · Arşivlenmiş sürüm" : thread.conflict_with && !thread.review ? " · Sürüm incelemesi" : ""}</small>
                        </span>
                        <ChevronRight size={17} aria-hidden />
                      </button>
                    </Item>
                  </li>
                ))}
              </ul>
            )}
            {offset !== null && <Button variant="glass" type="button" disabled={busy} onClick={more}>Daha fazla göster</Button>}
          </Card>
          {(detail || activeDetail) && <Card intensity="subtle" role="region" ref={detailRef} className={styles.card + " " + styles.stack + " " + styles.transcript} aria-label="Sohbet ayrıntısı">
            {detail ? (
              <>
                <div>
                  <h2 className={styles.headline}>{detail.title}</h2>
                  <p className={styles.muted}>{providerLabels[detail.provider]} · {detail.account}{detail.date && " · " + dateLabel(detail.date)}</p>
                  <p className={styles.muted}>{detail.file} · Kayıt {detail.index + 1}</p>
                </div>
                <div className={styles.toolbar}>
                  <Button variant="glass" asChild><a href={exportLink("json", emptyFilters, detail.id)}>JSON</a></Button>
                  <Button variant="glass" asChild><a href={exportLink("md", emptyFilters, detail.id)}>Markdown</a></Button>
                </div>
                {detail.conflict_with && (
                  <div className={styles.warning}>
                    <p>Aynı sohbet kimliği için farklı içerik bulundu. {detail.review === "kept" ? "Bu sürüm korundu." : detail.review === "archived" ? "Bu sürüm arşivlendi." : "İnceleme bekliyor."}</p>
                    <div className={styles.toolbar}>
                      <Button type="button" variant="glass" onClick={() => open(detail.conflict_with!)}>Önceki sürümü aç</Button>
                      {detail.review !== "kept" && <Button type="button" variant="glass" onClick={() => review("kept")}>Bu sürümü koru</Button>}
                      {detail.review !== "archived" && <Button type="button" variant="glass" onClick={() => review("archived")}>Sürümü arşivle</Button>}
                    </div>
                  </div>
                )}
                {detail.messages.map((entry, index) => <ThreadMessage key={index} message={entry} position={index} thread={detail.id} />)}
              </>
            ) : <p className={styles.muted}>Sohbet yükleniyor…</p>}
          </Card>}
        </div>
      </div>
    </div>
  );
}
