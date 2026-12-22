"use client";

import Link from "next/link";
import { useEffect,useState,type FormEvent } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { api,message } from "./client";

type StoredFile={name:string;label:string;size:number};

export default function Documents({workspace,record,returnTo,demo}:{workspace:string;record:string;returnTo:string;demo:boolean}){
  const [files,setFiles]=useState<StoredFile[]>([]);
  const [selected,setSelected]=useState<File|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const query=new URLSearchParams({workspace,record}).toString();
  const endpoint="/api/documents?"+query;
  useEffect(()=>{
    if(demo) return;
    const controller=new AbortController();
    api<{files:StoredFile[]}>(endpoint,"GET",undefined,controller.signal).then(result=>setFiles(result.files))
      .catch((error:unknown)=>{if(!controller.signal.aborted)setError(message(error));});
    return ()=>controller.abort();
  },[demo,endpoint]);
  async function upload(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected)return;
    const form=event.currentTarget;
    setBusy(true);setError("");setNotice("");
    const data=new FormData();
    data.append("workspace",workspace);data.append("record",record);data.append("file",selected);
    try{
      const result=await api<StoredFile>("/api/documents","POST",data);
      setFiles(items=>[result,...items]);setSelected(null);form.reset();setNotice("Dosya kaydedildi.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function remove(file:StoredFile){
    if(!confirm(file.label+" silinsin mi?"))return;
    setBusy(true);setError("");setNotice("");
    try{
      await api("/api/documents","DELETE",{workspace,record,file:file.name});
      setFiles(items=>items.filter(item=>item.name!==file.name));setNotice("Dosya silindi.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  return <div className="wog-stack">
    <Link className="wog-button" href={returnTo}>Kayda dön</Link>
    <section className="wog-panel wog-stack">
      <h2>Belgeler</h2>
      {demo ? <p>Belgeler için Supabase oturumu gerekiyor.</p> : <>
        {!files.length && <p>Bu kayda bağlı belge yok.</p>}
        {files.map(file=><div key={file.name} className="wog-line">
          <a href={endpoint+"&file="+encodeURIComponent(file.name)}><Download size={17}/> {file.label || "Dosyayı indir"}</a>
          <button className="wog-button" disabled={busy} onClick={()=>void remove(file)} aria-label={file.label+" dosyasını sil"}><Trash2 size={17}/></button>
        </div>)}
        <form className="wog-form" onSubmit={upload}>
          <label>PDF, görsel veya metin<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
            onChange={e=>setSelected(e.target.files?.item(0) ?? null)} required/></label>
          <button className="wog-button wog-primary" type="submit" disabled={busy || !selected}><Upload size={17}/> Belge ekle</button>
        </form>
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  </div>;
}
