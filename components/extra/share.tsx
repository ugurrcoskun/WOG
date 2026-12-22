"use client";
import Link from "next/link";
import { useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Workspace } from "@/lib/shared/model";
import { api,message } from "./client";

export default function Share({title,text,link}:{title:string;text:string;link:string}) {
  const [name,setName]=useState(title || link || "Paylaşılan kayıt");
  const [body,setBody]=useState(text);
  const [url,setUrl]=useState(link);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const router=useRouter();
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError("");
    try{
      const scopes=await api<{workspaces:Workspace[]}>("/api/workspace");
      const personal=scopes.workspaces.find(w=>w.type==="personal");
      if(!personal) throw new Error("Kişisel alan bulunamadı.");
      const result=await api<{id:string}>("/api/records","POST",{
        kind:"capture",title:name,body,url:url || null,workspace_id:personal.id,
      });
      router.push("/inbox?workspace="+personal.id+"&record="+result.id);
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  return <main className="wog-standalone wog-stack"><form className="wog-panel wog-form" onSubmit={save}>
    <h1>Paylaşılan kaydı ekle</h1>
    <p>Hedef kişisel alanın.</p>
    <label>Başlık<input value={name} required maxLength={180} onChange={e=>setName(e.target.value)}/></label>
    <label>Bağlantı<input type="url" value={url} maxLength={2048} onChange={e=>setUrl(e.target.value)}/></label>
    <label>Metin<textarea value={body} maxLength={6000} onChange={e=>setBody(e.target.value)}/></label>
    <div className="wog-extra-row"><button className="wog-button wog-primary" disabled={busy}>Kişisel alana kaydet</button>
      <Link className="wog-button" href="/inbox">Vazgeç</Link></div>
    {error && <p role="alert">{error}</p>}
  </form></main>;
}
