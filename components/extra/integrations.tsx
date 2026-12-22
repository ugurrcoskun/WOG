"use client";

import { useEffect, useState, type FormEvent } from "react";
import { GitFork, KeyRound, Link2, Save } from "lucide-react";
import Link from "next/link";
import { api, message } from "./client";

const names = {openai:"OpenAI",anthropic:"Claude",gemini:"Gemini",openrouter:"OpenRouter"} as const;
const examples = {openai:"gpt-4.1-mini",anthropic:"claude-haiku-4-5",gemini:"gemini-helium",openrouter:"openai/gpt-4.1-mini"};
type Provider = keyof typeof names;
type Connection = {provider:Provider;model:string;monthly_limit:number;used:number};
type State = { configurable:boolean; connections:Connection[] };
type GithubRepo = { title:string; summary:string; url:string; license:string|null; stars:number; updated_at:string|null };

export default function Integrations() {
  const [state,setState] = useState<State|null>(null);
  const [provider,setProvider] = useState<Provider>("openai");
  const [model,setModel] = useState<string>(examples.openai);
  const [key,setKey] = useState("");
  const [limit,setLimit] = useState(50);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [username,setUsername]=useState("");
  const [page,setPage]=useState(1);
  const [more,setMore]=useState(false);
  const [query,setQuery]=useState("");
  const [repositories,setRepositories]=useState<GithubRepo[]>([]);
  const [githubNotice,setGithubNotice]=useState("");
  useEffect(()=>{
    const controller = new AbortController();
    api<State>("/api/provider","GET",undefined,controller.signal).then(setState)
      .catch((error:unknown)=>{if(!controller.signal.aborted)setError(message(error));});
    return ()=>controller.abort();
  },[]);
  function select(id:Provider) {
    const current=state?.connections.find(item=>item.provider===id);
    setProvider(id);setModel(current?.model ?? examples[id]);setLimit(current?.monthly_limit ?? 50);setKey("");
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      await api("/api/provider","POST",{provider,model,monthly_limit:limit,...(key?{api_key:key}:{})});
      setKey("");
      setState(await api<State>("/api/provider"));
      setNotice("Ayar kaydedildi. Bağlantı ilk model isteğinde doğrulanır.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function disconnect(id:Provider){
    if(!confirm(names[id]+" bağlantısındaki API anahtarı kaldırılsın mı?")) return;
    setBusy(true);setError("");
    try{
      await api("/api/provider","DELETE",{provider:id});
      setState(await api<State>("/api/provider"));
      setNotice("API anahtarı kaldırıldı.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function preview(account:string, index:number){
    setBusy(true);setGithubNotice("");setRepositories([]);setError("");setMore(false);
    try{
      const result=await api<{repositories:GithubRepo[];hasMore:boolean}>("/api/github?username="+encodeURIComponent(account)+"&page="+index);
      setRepositories(result.repositories);setPage(index);setQuery(account);setMore(result.hasMore);
      setGithubNotice(result.repositories.length
        ? result.repositories.length+" depo gösteriliyor. Sayfa "+index+"."
        : "Herkese açık yıldızlı depo bulunamadı.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function importRepo(repository:GithubRepo){
    setBusy(true);setError("");setGithubNotice("");
    try{
      const r=await api<{status:string}>("/api/github","POST",{repository});
      setGithubNotice(r.status==="duplicate" ? "Bu depo daha önce kaydedildi." : "Depo Kayıtlar’a eklendi.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  return <div className="wog-stack">
    <section className="wog-panel wog-stack">
      <h2><KeyRound size={21}/> Model sağlayıcıları</h2>
      {Object.entries(names).map(([id,name])=>{
        const row = state?.connections.find(c=>c.provider===id);
        return <div key={id} className="wog-line"><div><strong>{name}</strong><p>{row ? row.model+" · "+row.used+"/"+row.monthly_limit+" istek" : "Bağlı değil"}</p></div>
          {row && <button className="wog-button" disabled={busy} onClick={()=>void disconnect(row.provider)}>Anahtarı kaldır</button>}
        </div>;
      })}
      {state?.configurable ? <form className="wog-form" onSubmit={save}>
        <div className="wog-extra-row">
          <label>Sağlayıcı<select value={provider} onChange={e=>select(e.target.value as Provider)}>
            {Object.entries(names).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Model kimliği<input value={model} onChange={e=>setModel(e.target.value)} required maxLength={100}/></label>
        </div>
        <label>API anahtarı<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}
          maxLength={512} placeholder="Yeni anahtar"/></label>
        <label>Aylık istek sınırı<input type="number" min={1} max={1000} value={limit} onChange={e=>setLimit(Number(e.target.value))} required/></label>
        <button className="wog-button wog-primary" disabled={busy} type="submit"><Save size={17}/> Model ayarını kaydet</button>
      </form> : <p>{state ? "Bu ortamda API anahtarı kasası kapalı." : "Bağlantılar yükleniyor…"}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
    <section className="wog-panel wog-stack">
      <h2><GitFork size={21}/> GitHub yıldızları</h2>
      <p>Herkese açık yıldızlı depoları bir kullanıcı adıyla önizle ve seçtiğin depoyu kişisel Kayıtlar’a ekle.</p>
      <form className="wog-form" onSubmit={event=>{event.preventDefault();void preview(username,1);}}>
        <label>GitHub kullanıcı adı<input required maxLength={39} value={username} onChange={e=>setUsername(e.target.value)}/></label>
        <button className="wog-button" type="submit" disabled={busy}>Depoları getir</button>
      </form>
      {githubNotice&&<p role="status">{githubNotice}</p>}
      {(page>1 || more) && <div className="wog-extra-row">
        <button className="wog-button" type="button" disabled={busy || page===1} onClick={()=>void preview(query,page-1)}>Önceki sayfa</button>
        <button className="wog-button" type="button" disabled={busy || !more} onClick={()=>void preview(query,page+1)}>Sonraki sayfa</button>
      </div>}
      {repositories.map(repo=><div className="wog-line" key={repo.url}>
        <div><strong>{repo.title}</strong><p>{repo.stars} yıldız{repo.license && " · "+repo.license}</p></div>
        <button className="wog-button" disabled={busy} onClick={()=>void importRepo(repo)}>Kaydet</button>
      </div>)}
    </section>
    <section className="wog-panel wog-stack">
      <h2><Link2 size={21}/> Diğer kaynaklar</h2>
      <p>WhatsApp topluluk/link grubundan dışa aktarılan veya yapıştırılan günlük bağlantıları ayıklayıp Kişisel veya Ekip Kayıtlar’a aktarabilirsin. Instagram, X ve YouTube bağlantıları da Kayıtlar’da desteklenir.</p>
      <div className="wog-extra-row">
        <Link className="wog-button wog-primary" href="/inbox?whatsapp=1">WhatsApp link ayıklayıcı</Link>
        <Link className="wog-button" href="/inbox">Kayıtlar</Link>
        <Link className="wog-button" href="/archive">Sohbet içe aktar</Link>
      </div>
    </section>
    {error && <p className="wog-callout" role="alert">{error}</p>}
  </div>;
}
