"use client";

import { useEffect,useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ShieldCheck, UsersRound } from "lucide-react";
import { api,message } from "./client";
import type { User } from "@/lib/shared/model";

type Profile={user:User;preferences:{theme:string;solid:boolean;locale:string;daily_digest:boolean;onboarded?:boolean}};
export default function Onboarding(){
  const [profile,setProfile]=useState<Profile|null>(null);
  const [code,setCode]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  useEffect(()=>{
    const controller=new AbortController();
    api<Profile>("/api/settings","GET",undefined,controller.signal).then(setProfile)
      .catch((error:unknown)=>{if(!controller.signal.aborted)setError(message(error));});
    return ()=>controller.abort();
  },[]);
  async function complete(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!profile)return;
    setBusy(true);setError("");
    try{
      await api("/api/settings","POST",{name:profile.user.name,timezone:profile.user.timezone,
        preferences:{...profile.preferences,onboarded:true}});
      router.replace("/today");router.refresh();
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function accept(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      await api("/api/workspace","POST",{action:"accept",token:code});
      setCode("");setNotice("Ekip üyeliği etkin.");
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  return <div className="wog-stack">
    <section className="wog-panel wog-stack">
      <h2><ShieldCheck size={22}/> Kişisel alanın hazır</h2>
      <p>Özel takvimin, sohbetlerin ve hafızan diğer ekip üyelerine kapalıdır. Hizmet altyapısını yöneten yetkili operatörler veritabanına erişebilir. Bir kayıt paylaşırken hedef ekibi sen seçersin.</p>
    </section>
    <form className="wog-panel wog-form" onSubmit={complete}>
      <h2>Profilini ayarla</h2>
      <label>Görünen ad<input required maxLength={80} disabled={!profile} value={profile?.user.name ?? ""}
        onChange={event=>profile && setProfile({...profile,user:{...profile.user,name:event.target.value}})}/></label>
      <label>Saat dilimi<input required disabled={!profile} value={profile?.user.timezone ?? ""}
        onChange={event=>profile && setProfile({...profile,user:{...profile.user,timezone:event.target.value}})}/></label>
      <div className="wog-extra-row"><button className="wog-button wog-primary" disabled={!profile || busy}>
        Çalışma alanını aç <ArrowRight size={18}/>
      </button><Link className="wog-button" href="/integrations">Model ayarlarına git</Link></div>
    </form>
    <form className="wog-panel wog-form" onSubmit={accept}>
      <h2><UsersRound size={21}/> Bir ekibe katıl</h2>
      <label>Ekip davet kodu<input autoComplete="off" type="password" value={code} minLength={22} maxLength={160}
        required onChange={event=>setCode(event.target.value)}/></label>
      <button className="wog-button" disabled={busy || !code.trim()}>Daveti kabul et</button>
      {notice && <p role="status">{notice}</p>}
    </form>
    {error && <p className="wog-callout" role="alert">{error}</p>}
  </div>;
}
