"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";

export default function Login({ configured, demo, linkError, destination }: { configured: boolean; demo: boolean; linkError: boolean; destination: "/today" | "/applications" | "/archive" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [requested, setRequested] = useState(false);
  const [notice, setNotice] = useState(linkError ? "Giriş bağlantısı geçersiz, süresi dolmuş veya farklı tarayıcıda açılmış olabilir." : "");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({ action: requested ? "verify" : "request", email, code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (requested) { router.replace(result.redirect === "/onboarding" ? "/onboarding" : destination); router.refresh(); }
      else setRequested(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Giriş isteği tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <WogLiquidLens
      tone="elevated"
      borderRadius="28px"
      refraction={1.35}
      bevel={0.18}
      frost={5}
      edgeHighlight={0.98}
      className="wog-login-lens"
    >
      <section className="wog-login-card">
        <h2>WOG’a giriş yap</h2>
        <p>Ekibinin davet ettiği e-posta adresini kullan.</p>
        {configured ? <form onSubmit={submit} className="wog-form">
          <label>E-posta<input type="email" autoComplete="email" value={email}
            readOnly={requested} required onChange={e => setEmail(e.target.value)} /></label>
          {requested && <>
            <p role="status">Adres davetliyse e-postana bir giriş bağlantısı veya kodu ulaşacak. Bağlantıya aynı tarayıcıda tıkla ya da kod varsa aşağıya yaz.</p>
            <label>Giriş kodu (varsa)<input inputMode="numeric" autoComplete="one-time-code"
              value={code} maxLength={10} required onChange={e => setCode(e.target.value)} /></label>
          </>}
          <button className="wog-button wog-primary" type="submit" disabled={busy}>
            {busy ? "Bekleyin…" : requested ? "Kod ile oturum aç" : "Giriş bağlantısı gönder"} <ArrowRight size={17} />
          </button>
          {requested && <button className="wog-button" type="button" onClick={() => {
            setRequested(false); setCode(""); setNotice("");
          }}>E-posta adresini değiştir</button>}
          {notice && <p role="alert">{notice}</p>}
        </form> : <p className="wog-login-notice">Bu ortamda Supabase giriş ayarları eksik.</p>}
        {demo && <form className="wog-form" action={destination === "/today" ? "/demo" : "/demo?next=" + destination.slice(1)} method="post">
          <button className="wog-button" type="submit">Yerel demoyu aç <ArrowRight size={17} /></button>
          <small>Sentetik kayıtlar ve bu tarayıcıya özel demo alanı.</small>
        </form>}
      </section>
    </WogLiquidLens>
  );
}
