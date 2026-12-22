import { NextResponse } from "next/server";
import { serverDb, supabaseConfigured } from "@/lib/server/supabase";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  if (token_hash && token_hash.length <= 256 && (type === "email" || type === "invite" || type === "magiclink") && supabaseConfigured()) {
    const db = await serverDb();
    const result = await db.auth.verifyOtp({ type, token_hash });
    if (!result.error && result.data.user?.email_confirmed_at) return new NextResponse(null, {status:303,headers:{Location:"/today","Cache-Control":"no-store"}});
  }
  return new NextResponse(null, {status:303,headers:{Location:"/login?error=invite","Cache-Control":"no-store"}});
}
