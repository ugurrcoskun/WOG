"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bell, LogOut, Palette, Save, UserRound } from "lucide-react";
import CalendarPrivacy from "./calendar-privacy";
import { useAppearance } from "./theme";
import { api, message } from "./client";
import type { User, Workspace } from "@/lib/shared/model";
import { isThemeMode, type ThemeMode } from "@/lib/shared/appearance";

type Preferences = {theme:ThemeMode;solid:boolean;daily_digest:boolean;locale:"tr"|"en"};
type Digest = {day:string;content:{records:{id:string;kind:string;title:string;at:string|null}[]}};
type State = {user:User;preferences:Preferences;digest:Digest|null};

export default function Settings() {
  const router = useRouter();
  const { mode, applySavedAppearance } = useAppearance();
  const [draftTheme, setDraftTheme] = useState<ThemeMode | null>(null);
  const [scopes,setScopes]=useState<Workspace[]>([]);
  const [exportScope,setExportScope]=useState("");
  const [state,setState]=useState<State|null>(null);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    api<State>("/api/settings","GET",undefined,controller.signal)
      .then(setState)
      .catch((error:unknown)=>{if(!controller.signal.aborted)setError(message(error));});
    api<{workspaces:Workspace[]}>("/api/workspace","GET",undefined,controller.signal)
      .then(({workspaces})=>{setScopes(workspaces);setExportScope(workspaces.find(w=>w.type==="personal")?.id ?? "");})
      .catch(()=>undefined);
    return ()=>controller.abort();
  },[]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state) return;
    setBusy(true);setError("");setFeedback("");
    try {
      const preferences = { ...state.preferences, theme: draftTheme ?? mode };
      await api("/api/settings","POST",{name:state.user.name,timezone:state.user.timezone,preferences});
      applySavedAppearance(preferences);
      setDraftTheme(null);
      setFeedback("Tercihler kaydedildi.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function logout(){
    setError("");
    try{await api("/api/auth","POST",{action:"logout"}); router.replace("/login"); router.refresh();}
    catch(error){setError(message(error));}
  }
  function preference<K extends keyof Preferences>(key:K,value:Preferences[K]) {
    setState(current=>current ? {...current,preferences:{...current.preferences,[key]:value}} : current);
  }
  if(!state) return <p role={error?"alert":"status"}>{error || "Ayarlar yükleniyor…"}</p>;
  return <div className="wog-stack">
    <form className="wog-panel wog-form" onSubmit={save}>
      <h2><UserRound size={20}/> Profil</h2>
      <div className="wog-extra-row">
        <label>Görünen ad<input required maxLength={80} value={state.user.name}
          onChange={e=>setState({...state,user:{...state.user,name:e.target.value}})}/></label>
        <label>Saat dilimi<input required value={state.user.timezone}
          onChange={e=>setState({...state,user:{...state.user,timezone:e.target.value}})}/></label>
      </div>
      <h2><Palette size={20}/> Görünüm</h2>
      <label>Tema<select value={draftTheme ?? mode} onChange={event => {
        const value = event.target.value;
        if (isThemeMode(value)) setDraftTheme(value);
      }}>
        <option value="system">Sistem</option><option value="light">Gündüz</option><option value="dark">Gece</option>
      </select></label>
      <label className="wog-check"><input type="checkbox" checked={state.preferences.solid}
        onChange={e=>preference("solid",e.target.checked)}/> Şeffaflığı azalt</label>
      <h2><Bell size={20}/> Özet</h2>
      <label className="wog-check"><input type="checkbox" checked={state.preferences.daily_digest}
        onChange={e=>preference("daily_digest",e.target.checked)}/> Günlük kişisel özeti aç</label>
      {state.digest && <details><summary>{state.digest.day} özeti</summary><ul>
        {state.digest.content.records.map(r=><li key={r.id}>{r.title}</li>)}
      </ul>{!state.digest.content.records.length && <p>Bu özet için yaklaşan kayıt yok.</p>}</details>}
      <button className="wog-button wog-primary" type="submit" disabled={busy}><Save size={17}/>{busy?"Kaydediliyor…":"Tercihleri kaydet"}</button>
      {feedback && <p role="status">{feedback}</p>}
    </form>
    <section className="wog-panel wog-stack">
      <h2>Hesap ve veriler</h2>
      <p>Kişisel hafıza ve sohbetlerin diğer ekip üyelerine kapalıdır. Hizmet altyapısının yetkili operatörleri veritabanı erişimine sahip olabilir.</p>
      <div className="wog-extra-row">
        <Link className="wog-button" href="/memory">Hafızayı yönet</Link>
        <Link className="wog-button" href="/archive">Sohbet arşivini yönet</Link>
        <button className="wog-button" onClick={()=>void logout()}><LogOut size={17}/> Oturumu kapat</button>
      </div>
    </section>
    <CalendarPrivacy teams={scopes.filter(scope=>scope.type==="team")}/>
    {scopes.length>0 && <section className="wog-panel wog-form">
      <h2>Çalışma alanını dışa aktar</h2>
      <label>Veri kapsamı<select value={exportScope} onChange={e=>setExportScope(e.target.value)}>
        {scopes.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select></label>
      {exportScope && <div className="wog-extra-row">
        <a className="wog-button" href={"/api/workspace/export?workspace="+exportScope+"&format=json"}>Kayıtlar JSON</a>
        <a className="wog-button" href={"/api/workspace/export?workspace="+exportScope+"&format=csv&kind=application"}>Başvurular CSV</a>
        <a className="wog-button" href={"/api/workspace/export?workspace="+exportScope+"&format=ics&kind=event"}>Takvim ICS</a>
      </div>}
    </section>}
    {error && <p className="wog-callout" role="alert">{error}</p>}
  </div>;
}
