import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { uuid, type User } from "@/lib/shared/model";
import { readAppearance, type Appearance } from "@/lib/shared/appearance";
import { demoAvailable, demoState } from "./demo";
import { databaseError, fail } from "./http";
import { serverDb, supabaseConfigured } from "./supabase";

export { withDemoFeature } from "./demo";
export const demoCookie = "wog-demo";

export type Session = { user: User; appearance: Appearance } & (
  { mode: "demo" } | { mode: "supabase"; db: SupabaseClient }
);

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  if (demoAvailable()) {
    const demoId = uuid.safeParse(jar.get(demoCookie)?.value);
    if (demoId.success) {
      return demoState(demoId.data, ({profile: {id, name, timezone, preferences}}) => ({
        mode: "demo", user: {id, name, timezone}, appearance: readAppearance(preferences),
      }));
    }
  }
  if (!supabaseConfigured() || !jar.getAll().some(({name}) => name.startsWith("sb-"))) return null;

  const db = await serverDb();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user?.email_confirmed_at) return null;
  const { id } = data.user;
  const profile = await db.from("profiles").select("display_name,timezone,preferences").eq("user_id", id).maybeSingle();
  if (profile.error) databaseError(profile.error);
  return {
    mode: "supabase", db,
    appearance: readAppearance(profile.data?.preferences),
    user: {
      id, name: profile.data?.display_name || "Üye", timezone: profile.data?.timezone || "Europe/Istanbul",
    },
  };
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) fail(401, "Oturum açın.");
  return session;
}
