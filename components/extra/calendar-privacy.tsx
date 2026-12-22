"use client";
import { useEffect,useState } from "react";
import type { Workspace } from "@/lib/shared/model";
import { api,message } from "./client";

type State={workspace:string;available:boolean;visibility:"none"|"free_busy"};
export default function CalendarPrivacy({teams}:{teams:Workspace[]}){
  const [selected,setSelected]=useState("");
  const [loaded,setLoaded]=useState<State|null>(null);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!selected) return;
    const controller=new AbortController();
    api<Omit<State,"workspace">>("/api/calendar/sharing?workspace="+selected,"GET",undefined,controller.signal)
      .then(data=>setLoaded({workspace:selected,...data}))
      .catch((error:unknown)=>{if(!controller.signal.aborted)setNotice(message(error));});
    return ()=>controller.abort();
  },[selected]);
  async function setVisibility(visibility:State["visibility"]){
    setBusy(true);setNotice("");
    const workspace=selected;
    try{
      await api("/api/calendar/sharing","POST",{workspace,visibility});
      setLoaded({workspace,available:true,visibility});
      setNotice(visibility==="free_busy" ? "Bu ekip için meşgul aralıkları açıldı." : "Meşgul aralığı paylaşımı kapatıldı.");
    }catch(error){setNotice(message(error));}finally{setBusy(false);}
  }
  if(!teams.length)return null;
  const current=loaded?.workspace===selected ? loaded : null;
  return <section className="wog-panel wog-form">
    <h2>Takvim gizliliği</h2>
    <p>Seçtiğin ekip, çakışma kontrolünde yalnız meşgul saat aralıklarını kullanabilir. Etkinlik başlıkları ve içerikleri özel kalır.</p>
    <label>Ekip<select value={selected} disabled={busy} onChange={e=>{setNotice("");setSelected(e.target.value);}}>
      <option value="">Ekip seç</option>{teams.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}
    </select></label>
    {current?.available && <label className="wog-check"><input type="checkbox" checked={current.visibility==="free_busy"} disabled={busy}
      onChange={e=>void setVisibility(e.target.checked?"free_busy":"none")}/> Meşgul aralıklarını paylaş</label>}
    {current && !current.available && <small>Bu ayar gerçek ekip üyeliğinde kullanılabilir.</small>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
