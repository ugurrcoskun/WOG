"use client";

import { ArrowDownToLine, FileUp, LockKeyhole, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/glass/button";
import { Card } from "@/components/glass/card";
import { Item } from "@/components/glass/item";
import { useEffect, useState, type FormEvent } from "react";
import { memoryCategories, memoryCategoryLabels, type ArchiveThread, type MemoryFact } from "@/lib/archive/types";
import type { MemoryImportReport } from "@/lib/archive/repository";
import { dateLabel, messageFor, mutation, requestData } from "./client";
import styles from "./archive.module.css";

type Draft = Pick<MemoryFact, "category" | "fact_key" | "value" | "status" | "sensitivity" | "source_thread_id" | "source_message_position">;
type Source = { id: string; position: number; title: string; excerpt: string };

const emptyDraft: Draft = {
  category: "profile", fact_key: "", value: "", status: "confirmed", sensitivity: "normal",
  source_thread_id: null, source_message_position: null,
};

const statusLabel: Record<MemoryFact["status"], string> = { confirmed: "Doğrulandı", suggested: "Öneri", hidden: "Gizli" };

function sourceHref(thread: string, position: number) {
  return "/archive?thread=" + thread + "#message-" + position;
}

function selectedExport(format: "json" | "md" | "zip", ids: string[], sensitive: boolean) {
  const query = new URLSearchParams({ scope: "memory", format });
  if (sensitive) query.set("sensitive", "1");
  for (const id of ids) query.append("fact", id);
  return "/api/export?" + query;
}

export default function MemoryPanel({ demo }: { demo: boolean }) {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [edit, setEdit] = useState<MemoryFact | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [source, setSource] = useState<Source | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<MemoryFact | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [sensitive, setSensitive] = useState(false);
  const [importReport, setImportReport] = useState<MemoryImportReport | null>(null);
  const [category, setCategory] = useState<MemoryFact["category"] | "">("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    requestData<{ facts: MemoryFact[] }>("/api/memory", { signal: controller.signal })
      .then((result) => setFacts(result.facts))
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(messageFor(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });

    const query = new URLSearchParams(window.location.search);
    const id = query.get("thread");
    const position = Number(query.get("message"));
    if (id && /^[0-9a-f-]{36}$/i.test(id) && query.has("message") && Number.isInteger(position) && position >= 0) {
      requestData<{ thread: ArchiveThread }>("/api/archive/threads/" + id, { signal: controller.signal })
        .then(({ thread }) => {
          const message = thread.messages[position];
          if (!message?.text.trim()) throw new Error("Kaynak mesaj bulunamadı.");
          setSource({ id, position, title: thread.title, excerpt: message.text.slice(0, 280) });
          setDraft({ ...emptyDraft, source_thread_id: id, source_message_position: position, status: "suggested" });
          setOpen(true);
        })
        .catch((cause: unknown) => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    }
    return () => controller.abort();
  }, []);

  function newFact() {
    setDraft(emptyDraft);
    setOpen(true);
    setSource(null);
    setEdit(null);
    requestAnimationFrame(() => document.getElementById("memory-fact-key")?.focus());
  }

  function editFact(fact: MemoryFact) {
    const { category, fact_key, value, status, sensitivity, source_thread_id, source_message_position } = fact;
    setDraft({ category, fact_key, value, status, sensitivity, source_thread_id, source_message_position });
    setSource(source_thread_id && source_message_position !== null ? {
      id: source_thread_id, position: source_message_position, title: "Kaynak mesaj", excerpt: fact.source_excerpt ?? "",
    } : null);
    setEdit(fact);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById("memory-fact-key")?.focus());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = edit
        ? await requestData<{ fact: MemoryFact }>("/api/memory/" + edit.id, mutation("PATCH", { fact: draft, revision: edit.revision }))
        : await requestData<{ fact: MemoryFact }>("/api/memory", mutation("POST", draft));
      setFacts((previous) => [result.fact, ...previous.filter((fact) => fact.id !== result.fact.id)]);
      if (result.fact.status !== "confirmed") setSelected((current) => current.filter((id) => id !== result.fact.id));
      setOpen(false);
      setNotice("Hafıza kaydı kaydedildi.");
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  async function erase(fact: MemoryFact) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestData("/api/memory/" + fact.id, mutation("DELETE", { revision: fact.revision, confirm: true }));
      setFacts((current) => current.filter((item) => item.id !== fact.id));
      setSelected((current) => current.filter((item) => item !== fact.id));
      if (edit?.id === fact.id) setOpen(false);
      setDeleting(null);
      setNotice("Hafıza kaydı silindi.");
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  async function restore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { report } = await requestData<{ report: MemoryImportReport }>("/api/memory/import", { method: "POST", body: new FormData(form) });
      setImportReport(report);
      form.reset();
      const result = await requestData<{ facts: MemoryFact[] }>("/api/memory");
      setFacts(result.facts);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  const shown = facts.filter((fact) => (!category || fact.category === category) &&
    (fact.fact_key + " " + fact.value).toLocaleLowerCase("tr").includes(filter.trim().toLocaleLowerCase("tr")));

  return (
    <div className={styles.root + " " + styles.stack}>
      <p className={styles.scope}><LockKeyhole size={14} aria-hidden /> {demo ? "Demo · " : ""}Kişisel hafıza yalnızca hesabınızdan erişilebilir.</p>
      {error && <p role="alert" className={styles.warning}>{error}</p>}
      {notice && <p role="status" className={styles.muted}>{notice}</p>}
      <div className={styles.grid + " " + styles.memoryGrid}>
        <Card role="region" className={styles.card + " " + styles.stack} aria-labelledby="memory-facts-title">
          <div className={styles.toolbar + " " + styles.toolbarHeading}>
            <h2 id="memory-facts-title" className={styles.headline + " " + styles.grow}>Hafıza kayıtları</h2>
            <Button variant="prominent" onClick={newFact} type="button"><Plus size={17} aria-hidden /> Yeni bilgi</Button>
          </div>
          <div className={styles.toolbar}>
            <label className={styles.field + " " + styles.grow}>Hafızada ara
              <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Ad veya içerik" />
            </label>
            <label className={styles.field + " " + styles.grow}>Kategori
              <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
                <option value="">Tümü</option>
                {memoryCategories.map((value) => <option key={value} value={value}>{memoryCategoryLabels[value]}</option>)}
              </select>
            </label>
          </div>
          {loading && <p className={styles.muted}>Hafıza yükleniyor…</p>}
          {!loading && !shown.length && <p className={styles.muted}>{facts.length ? "Bu filtreyle eşleşen kayıt yok." : "Hafıza henüz boş. Bir bilgi ekleyebilir veya arşivdeki bir mesajı kaynak seçebilirsiniz."}</p>}
          <ul className={styles.list}>
            {shown.map((fact) => (
              <Item key={fact.id} variant="muted" asChild>
                <li className={styles.fact}>
                  <div className={styles.toolbar}>
                    <strong className={styles.grow}>{fact.fact_key}</strong>
                    {fact.status === "confirmed" && (
                      <label className={styles.check}>
                        <input type="checkbox" className={styles.selectFact} checked={selected.includes(fact.id)}
                          disabled={selected.length >= 50 && !selected.includes(fact.id)}
                          onChange={({ target }) => setSelected((current) => target.checked ? [...current, fact.id] : current.filter((item) => item !== fact.id))}
                          aria-label={fact.fact_key + " kaydını dışa aktarım için seç"} />
                        Aktar
                      </label>
                    )}
                  </div>
                  <p className={styles.muted}>{memoryCategoryLabels[fact.category]} · {statusLabel[fact.status]}{fact.sensitivity === "sensitive" ? " · Hassas" : ""}</p>
                  <p>{fact.value}</p>
                  <div className={styles.toolbar}>
                    {fact.source_thread_id && fact.source_message_position !== null && (
                      <Link className={styles.action} href={sourceHref(fact.source_thread_id, fact.source_message_position)}>Kaynak mesaj</Link>
                    )}
                    <Button type="button" variant="glass" onClick={() => editFact(fact)}><Pencil size={16} aria-hidden /> Düzenle</Button>
                    <Button type="button" variant="glass" onClick={() => setDeleting(fact)}><Trash2 size={16} aria-hidden /> Sil</Button>
                  </div>
                  {deleting?.id === fact.id && (
                    <div className={styles.confirm}>
                      <p>“{fact.fact_key}” hafızadan kalıcı olarak kaldırılsın mı?</p>
                      <div className={styles.toolbar}>
                        <Button type="button" variant="destructive" disabled={busy} onClick={() => erase(fact)}>Kalıcı olarak sil</Button>
                        <Button type="button" variant="glass" onClick={() => setDeleting(null)}>Vazgeç</Button>
                      </div>
                    </div>
                  )}
                </li>
              </Item>
            ))}
          </ul>
        </Card>

        <div className={styles.stack}>
          {open && (
            <Card role="region" className={styles.card + " " + styles.stack} aria-labelledby="memory-form-title">
              <h2 id="memory-form-title" className={styles.headline}>{edit ? "Bilgiyi düzenle" : "Hafızaya bilgi ekle"}</h2>
              <form className={styles.form} onSubmit={save}>
                <label className={styles.field} htmlFor="memory-fact-key">Kayıt adı
                  <input id="memory-fact-key" required maxLength={100} value={draft.fact_key}
                    onChange={(event) => setDraft({ ...draft, fact_key: event.target.value })} />
                </label>
                <label className={styles.field}>Bilgi
                  <textarea required maxLength={4000} value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} />
                </label>
                <label className={styles.field}>Kategori
                  <select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as Draft["category"] })}>
                    {memoryCategories.map((value) => <option key={value} value={value}>{memoryCategoryLabels[value]}</option>)}
                  </select>
                </label>
                <label className={styles.field}>Durum
                  <select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as Draft["status"] })}>
                    {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className={styles.check}><input type="checkbox" checked={draft.sensitivity === "sensitive"}
                  onChange={({ target }) => setDraft({ ...draft, sensitivity: target.checked ? "sensitive" : "normal" })} /> Hassas bilgi</label>
                {source && (
                  <Item variant="muted" className={styles.message}>
                    <Link href={sourceHref(source.id, source.position)}>{source.title}</Link>
                    <p>{source.excerpt}</p>
                    <Button type="button" variant="glass" onClick={() => {
                      setDraft({ ...draft, source_thread_id: null, source_message_position: null });
                      setSource(null);
                    }}>Kaynağı kaldır</Button>
                  </Item>
                )}
                <div className={styles.toolbar}>
                  <Button type="submit" variant="prominent" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</Button>
                  <Button type="button" variant="glass" onClick={() => setOpen(false)}>Vazgeç</Button>
                </div>
              </form>
            </Card>
          )}

          <Card role="region" className={styles.card + " " + styles.stack + " " + styles.intake} aria-labelledby="memory-export">
            <h2 id="memory-export" className={styles.headline}>Bağlamı dışa aktar</h2>
            <p className={styles.muted}>{selected.length ? selected.length + " kayıt seçildi." : "Doğruladığınız kayıtlar dışa aktarılır. Belirli kayıtları listeden seçebilirsiniz."}</p>
            <label className={styles.check}><input type="checkbox" checked={sensitive} onChange={(event) => setSensitive(event.target.checked)} /> Hassas bilgileri dahil et</label>
            <div className={styles.toolbar}>
              <Button variant="glass" asChild><a href={selectedExport("md", selected, sensitive)}><ArrowDownToLine size={17} aria-hidden /> Markdown</a></Button>
              <Button variant="glass" asChild><a href={selectedExport("json", selected, sensitive)}>JSON</a></Button>
              <Button variant="glass" asChild><a href={selectedExport("zip", selected, sensitive)}>ZIP</a></Button>
            </div>
            <Link className={styles.action} href="/archive">Sohbet arşivini aç</Link>
          </Card>
          <Card role="region" className={styles.card + " " + styles.stack} aria-labelledby="memory-import">
            <h2 id="memory-import" className={styles.headline}>Hafızayı içe aktar</h2>
            <form className={styles.form} onSubmit={restore}>
              <label className={styles.field}>Akış hafıza dosyası<input type="file" name="file" required accept=".zip,.json" aria-describedby="memory-import-help" /></label>
              <p id="memory-import-help" className={styles.muted}>Akış JSON veya ZIP dosyası, en fazla 4 MiB. Yeni kayıtlar kaynak bağlantısı olmadan öneri olarak eklenir.</p>
              <Button type="submit" variant="glass" disabled={busy}><FileUp size={17} aria-hidden /> Öneri olarak içe aktar</Button>
            </form>
            {importReport && (
              <div role="status">
                <p className={styles.muted}>{importReport.imported} öneri eklendi · {importReport.duplicates} tekrar · {importReport.conflicts} çelişki</p>
                {importReport.conflictingKeys.length > 0 && <p className={styles.muted}>Çelişen kayıtlar: {importReport.conflictingKeys.join(", ")}.</p>}
              </div>
            )}
          </Card>
          {edit && open && <p className={styles.muted}>Son güncelleme {dateLabel(edit.updated_at)}</p>}
        </div>
      </div>
    </div>
  );
}
