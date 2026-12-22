import { createClient } from "@supabase/supabase-js";
import { fail } from "./http";

export function adminConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

export function adminDb() {
  if (!adminConfigured()) fail(503, "Sunucu yönetim bağlantısı yapılandırılmadı.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
