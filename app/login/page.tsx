import { redirect } from "next/navigation";
import { CalendarDays, Layers3, ShieldCheck } from "lucide-react";
import Login from "@/components/extra/login";
import { demoAvailable } from "@/lib/server/demo";
import { getSession } from "@/lib/server/session";
import { supabaseConfigured } from "@/lib/server/supabase";

export const metadata = { title: "Giriş" };

export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;next?:string}>}) {
  const query = await searchParams;
  const destination = query.next === "applications" ? "/applications" : query.next === "archive" ? "/archive" : "/today";
  if (await getSession()) redirect(destination);
  const linkError = query.error === "invite";
  return <main className="wog-login">
    <section className="wog-login-story">
      <span className="wog-wordmark"><Layers3 size={27} /> WOG</span>
      <h1>Gününü kendi alanında topla.</h1>
      <p>Planını gör, yaklaşan işleri takip et ve ekiplerinle aynı takvimde buluş.</p>
      <div className="wog-login-detail"><CalendarDays /> Kişisel ve ekip takvimleri</div>
      <div className="wog-login-detail"><ShieldCheck /> Sana özel hafıza ve sohbet geçmişi</div>
    </section>
    <Login configured={supabaseConfigured()} demo={demoAvailable()} linkError={linkError} destination={destination} />
  </main>;
}
