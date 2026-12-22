import { NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { fail, readJson, route } from "@/lib/server/http";
import { demoCookie } from "@/lib/server/session";
import { serverDb, supabaseConfigured } from "@/lib/server/supabase";

const auth = z.object({
  action: z.enum(["request", "verify", "logout"]), email: z.email().optional(),
  code: z.string().regex(/^\d{6,10}$/).optional().or(z.literal("")),
});

export const POST = route(async request => {
  const parsed = auth.safeParse(await readJson(request));
  if (!parsed.success) fail(400, "E-posta adresini ve giriş kodunu kontrol et.");
  const { action, email, code } = parsed.data;
  if (action === "logout") {
    const jar = await cookies();
    jar.delete(demoCookie);
    if (supabaseConfigured()) {
      const db = await serverDb();
      await db.auth.signOut({ scope: "local" });
      for (const {name} of jar.getAll()) if (name.startsWith("sb-")) jar.delete(name);
    }
    return NextResponse.json({ ok: true });
  }
  if (!email || !supabaseConfigured()) fail(503, "Giriş hizmeti henüz yapılandırılmadı.");
  const db = await serverDb();
  if (action === "request") {
    const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    const result = await db.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${appOrigin}/auth/confirm` },
    });
    if (result.error?.status === 429) fail(429, "Biraz bekleyip yeniden deneyin.");
    if (result.error && (result.error.status ?? 0) >= 500) fail(503, "Giriş hizmeti şu anda kullanılamıyor.");
    return NextResponse.json({ ok: true });
  }
  if (!code) fail(400, "E-postadaki giriş kodunu yaz.");
  const result = await db.auth.verifyOtp({ email, token: code, type: "email" });
  if (result.error || !result.data.user?.email_confirmed_at) fail(401, "Kod geçersiz veya süresi dolmuş.");
  const profile = await db.from("profiles").select("preferences").eq("user_id",result.data.user.id).maybeSingle();
  return NextResponse.json({ ok: true, redirect: profile.data?.preferences?.onboarded === true ? "/today" : "/onboarding" });
});
