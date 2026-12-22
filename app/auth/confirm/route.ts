import { NextResponse } from "next/server";
import { serverDb, supabaseConfigured } from "@/lib/server/supabase";

async function destinationFor(db: Awaited<ReturnType<typeof serverDb>>, userId: string) {
  const profile = await db.from("profiles").select("preferences").eq("user_id", userId).maybeSingle();
  return profile.data?.preferences?.onboarded === true ? "/today" : "/onboarding";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  if (supabaseConfigured()) {
    const db = await serverDb();
    if (code && code.length <= 256) {
      const result = await db.auth.exchangeCodeForSession(code);
      if (!result.error && result.data.user?.email_confirmed_at) {
        const dest = await destinationFor(db, result.data.user.id);
        return new NextResponse(null, { status: 303, headers: { Location: dest, "Cache-Control": "no-store" } });
      }
    } else if (token_hash && token_hash.length <= 256 && (type === "email" || type === "invite" || type === "magiclink")) {
      const result = await db.auth.verifyOtp({ type, token_hash });
      if (!result.error && result.data.user?.email_confirmed_at) {
        const dest = await destinationFor(db, result.data.user.id);
        return new NextResponse(null, { status: 303, headers: { Location: dest, "Cache-Control": "no-store" } });
      }
    }
  }
  return new NextResponse(null, { status: 303, headers: { Location: "/login?error=invite", "Cache-Control": "no-store" } });
}
