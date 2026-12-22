"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, FileText, Mic, RotateCcw, Send, Sparkles } from "lucide-react";
import { DateTime } from "luxon";
import Link from "next/link";
import { actionSchema, type ProposedAction } from "@/lib/shared/agent";
import type { Workspace } from "@/lib/shared/model";
import { api, message } from "./client";
import Recorder from "./recorder";

const kindNames = { event:"Etkinlik",task:"Görev",note:"Not" };
const statuses: Record<string,string> = {
  created:"Oluşturuldu",updated:"Güncellendi",duplicate:"Zaten var",conflict:"Çakışma",
  needs_confirmation:"Onay gerekli",forbidden:"Yetki yok",failed:"Başarısız",undone:"Geri alındı",stale:"Kayıt değişti",
};
type Result = {request_id:string;status:string;error?:string;record?:{id:string;workspace_id:string;revision:number;href:string}};
type Thread = {id:string;title:string};
type Turn = {id:string;prompt:string;reply:string;provider:string;model:string};
type Member = {user_id:string;display_name:string};
type AssistantTab = "plan" | "chat";

function TargetMembers({workspaceId, value, onChange}: {workspaceId:string;value:string;onChange:(id:string)=>void}) {
  const [members,setMembers] = useState<Member[]>([]);
  const [error,setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<{members:Member[]}>("/api/workspace?members=" + workspaceId, "GET", undefined, controller.signal)
      .then(data=>setMembers(data.members)).catch((error:unknown)=>{if (!controller.signal.aborted) setError(message(error));});
    return ()=>controller.abort();
  },[workspaceId]);
  if (error) return <p role="alert">{error}</p>;
  return <label>Atanan üye<select value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">Atamasız</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
  </select></label>;
}

export default function Assistant({ voice = false, timezone, initialPrompt = "" }:
  { voice?:boolean; timezone:string; initialPrompt?:string }) {
  const [mode,setMode] = useState<AssistantTab>("plan");
  const [text,setText] = useState(initialPrompt);
  const [workspaces,setWorkspaces] = useState<Workspace[]>([]);
  const [actions,setActions] = useState<ProposedAction[]>([]);
  const [results,setResults] = useState<Result[]>([]);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [connections,setConnections] = useState<{provider:string;model:string}[]>([]);
  const [planningProvider,setPlanningProvider] = useState("");
  const [provider,setProvider] = useState("");
  const [thread,setThread] = useState("");
  const [threads,setThreads] = useState<Thread[]>([]);
  const [turns,setTurns] = useState<Turn[]>([]);
  const [memory,setMemory] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<{workspaces:Workspace[]}>("/api/workspace","GET",undefined,controller.signal),
      api<{connections:{provider:string;model:string}[]}>("/api/provider","GET",undefined,controller.signal),
      api<{threads:Thread[]}>("/api/assistant","GET",undefined,controller.signal),
    ]).then(([scopes,models,history])=>{
      setWorkspaces(scopes.workspaces);setConnections(models.connections);
      setProvider(models.connections[0]?.provider ?? "");setThreads(history.threads);
    }).catch((error:unknown)=>{if(!controller.signal.aborted) setNotice(message(error));});
    return ()=>controller.abort();
  },[]);
  const change = (id:string, fields:Partial<ProposedAction>) => setActions(rows=>rows.map(row=>row.request_id===id ? {...row,...fields} : row));

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setNotice("");
    try {
      if (mode === "plan") {
        const data = await api<{actions:ProposedAction[]}>("/api/assistant","POST",{mode,text,...(planningProvider ? {provider:planningProvider} : {})});
        setResults([]);setActions(data.actions);
        if (!data.actions.length) setNotice("Kayıt önerisi bulunamadı. Bir not, görev veya tarihli etkinlik tarif et.");
      } else {
        if (!provider) throw new Error("Önce bir model bağlantısı ekle.");
        const data = await api<{thread_id:string;turn:Turn;memory_keys:string[]}>("/api/assistant","POST",{
          mode,text,provider,...(thread ? {thread_id:thread} : {}), include_memory:memory,
        });
        setThread(data.thread_id);setTurns(items=>[...items,data.turn]);setText("");
        if (!thread) setThreads(items=>[{id:data.thread_id,title:text.slice(0,100)},...items]);
        if(data.memory_keys.length) setNotice("Kullanılan hafıza: " + data.memory_keys.join(", "));
      }
    } catch(error){setNotice(message(error));} finally {setBusy(false);}
  }

  async function commit(action:ProposedAction) {
    setBusy(true);setNotice("");
    try {
      const {problems: _, ...candidate} = action;
      void _;
      const data = actionSchema.parse(candidate);
      const response = await api<{results:Result[]}>("/api/assistant","POST",{mode:"commit", actions:[data]});
      setResults(items=>[...items.filter(item=>item.request_id!==action.request_id),...response.results]);
    } catch(error){setNotice(message(error));} finally {setBusy(false);}
  }

  async function undo(result:Result) {
    if (!result.record || !confirm("Bu işlemle oluşturulan kaydı geri al?")) return;
    setBusy(true);setNotice("");
    try {
      const { id, workspace_id, revision } = result.record;
      await api("/api/records","DELETE",{id,workspace_id,revision});
      setResults(items=>items.map(item=>item.request_id===result.request_id ? {...item,status:"undone",record:undefined} : item));
    } catch(error){setNotice(message(error));} finally{setBusy(false);}
  }

  async function openThread(id:string) {
    setBusy(true);setNotice("");
    try {
      const data = id ? await api<{turns:Turn[]}>("/api/assistant?thread=" + id) : { turns:[] };
      setThread(id);setTurns(data.turns);
    } catch(error){setNotice(message(error));} finally{setBusy(false);}
  }

  const local = (value:string|null)=>value ? DateTime.fromISO(value).setZone(timezone).toFormat("yyyy-MM-dd'T'HH:mm") : "";
  const iso = (value:string)=>value ? DateTime.fromISO(value,{zone:timezone}).toUTC().toISO() : null;

  return <div className="wog-stack">
    {voice ? <Recorder onText={setText} /> : <div className="wog-extra-row">
      <button className="wog-button" aria-pressed={mode==="plan"} onClick={()=>setMode("plan")}><FileText size={16}/> Komut önizlemesi</button>
      <button className="wog-button" aria-pressed={mode==="chat"} onClick={()=>setMode("chat")}><Sparkles size={16}/> Model sohbeti</button>
      <Link className="wog-button" href="/voice"><Mic size={16}/> Sesli kayıt</Link>
    </div>}
    {mode==="chat" && <section className="wog-panel wog-stack">
      <div className="wog-extra-row">
        <label>Sohbet<select value={thread} disabled={busy} onChange={e=>void openThread(e.target.value)}>
          <option value="">Yeni sohbet</option>{threads.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
        </select></label>
        <label>Model<select value={provider} onChange={e=>setProvider(e.target.value)}>
          <option value="">Model seç</option>{connections.map(c=><option key={c.provider} value={c.provider}>{c.provider} · {c.model}</option>)}
        </select></label>
      </div>
      {!connections.length && <p><Link href="/integrations">API anahtarı ekle</Link></p>}
      {turns.map(t=><article key={t.id} className="wog-turn">
        <p><ArrowUpRight size={17}/> {t.prompt}</p>
        <p><ArrowDownLeft size={17}/> {t.reply}</p>
        <small>{t.provider} · {t.model}</small>
      </article>)}
      <small>Modele mesajın ve bu sohbetin son beş mesaj çifti gönderilir.</small>
      <label className="wog-check"><input type="checkbox" checked={memory} onChange={e=>setMemory(e.target.checked)} /> İlgili doğrulanmış hafıza kayıtlarını modele gönder</label>
    </section>}
    <form className="wog-panel wog-form" onSubmit={submit}>
      <label>{voice ? "Transkript" : mode==="chat" ? "Mesaj" : "Komut"}
        <textarea value={text} onChange={e=>setText(e.target.value)} rows={4} required maxLength={6000}
          placeholder={mode==="chat" ? "Mesajını yaz…" : "Yarın 15:00’te 45 dakika değerlendirme toplantısı; yeni fikri not al"} />
      </label>
      {mode==="plan" && connections.length>0 && <label>Komut çözümleme<select value={planningProvider} onChange={e=>setPlanningProvider(e.target.value)}>
        <option value="">Yerel çözümleme</option>{connections.map(c=><option key={c.provider} value={c.provider}>{c.provider} · {c.model}</option>)}
      </select>{planningProvider && <small>Komut metni ve erişebildiğin ekip adları seçtiğin modele gönderilir.</small>}</label>}
      <button className="wog-button wog-primary" disabled={busy || (mode==="chat" && !provider)} type="submit">
        <Send size={17}/> {busy ? "İşleniyor…" : mode==="chat" ? "Modele gönder" : "Önerileri incele"}
      </button>
    </form>
    {notice && <p className="wog-callout" role="status">{notice}</p>}
    {mode==="plan" && actions.map(action=>{
      const result = results.find(item=>item.request_id===action.request_id);
      const done = ["created","duplicate","undone"].includes(result?.status ?? "");
      return <article className="wog-panel wog-form" key={action.request_id}>
        <h2>{kindNames[action.kind]}</h2>
        {!done && <>
          <label>Başlık<input value={action.title} maxLength={180} onChange={e=>change(action.request_id,{title:e.target.value})}/></label>
          <label>Hedef alan<select value={action.workspace_id ?? ""} onChange={e=>change(action.request_id,{
            workspace_id:e.target.value || null, assignee_user_id:null,
          })}>
            <option value="">Alan seç</option>{workspaces.map(w=><option key={w.id} value={w.id} disabled={w.role==="viewer"}>{w.name}</option>)}
          </select></label>
          {action.kind==="event" && <div className="wog-extra-row">
            <label>Başlangıç<input type="datetime-local" value={local(action.starts_at)} onChange={e=>change(action.request_id,{starts_at:iso(e.target.value)})} /></label>
            <label>Bitiş<input type="datetime-local" value={local(action.ends_at)} onChange={e=>change(action.request_id,{ends_at:iso(e.target.value)})} /></label>
          </div>}
          {action.kind==="task" && <>
            <label>Son tarih<input type="datetime-local" value={local(action.due_at)} onChange={e=>change(action.request_id,{due_at:iso(e.target.value)})}/></label>
            {action.workspace_id && workspaces.some(w=>w.id===action.workspace_id && w.type==="team") &&
              <TargetMembers key={action.workspace_id} workspaceId={action.workspace_id} value={action.assignee_user_id ?? ""}
                onChange={id=>change(action.request_id,{assignee_user_id:id || null})}/>}
          </>}
          {action.problems?.length && !result && <small>{action.problems.join(" ")}</small>}
          {result?.status==="conflict" && <label className="wog-check"><input type="checkbox" checked={!!action.allow_overlap}
            onChange={e=>change(action.request_id,{allow_overlap:e.target.checked})}/> Çakışmaya rağmen kaydet</label>}
          <button className="wog-button wog-primary" type="button" disabled={busy || !action.workspace_id || !action.title.trim() ||
            (action.kind==="event" && (!action.starts_at || !action.ends_at))}
            onClick={()=>void commit(action)}><Check size={17}/> Kaydı onayla</button>
        </>}
        {result && <div className="wog-extra-row" role="status">
          <strong>{statuses[result.status] ?? result.status}</strong>{result.error && <span>{result.error}</span>}
          {result.record && <Link href={result.record.href}>Kaydı aç</Link>}
          {result.status==="created" && result.record && <button className="wog-button" disabled={busy}
            onClick={()=>void undo(result)}><RotateCcw size={16}/> Geri al</button>}
        </div>}
      </article>;
    })}
  </div>;
}
