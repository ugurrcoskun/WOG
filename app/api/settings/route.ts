import { NextResponse } from "next/server";
import { z } from "zod";
import { demoState } from "@/lib/server/demo";
import { databaseError, fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { timeZone } from "@/lib/shared/model";

const preferences = z.object({
  theme: z.enum(["system","light","dark"]),
  solid: z.boolean(),
  daily_digest: z.boolean(),
  locale: z.enum(["tr","en"]),
  onboarded: z.boolean().optional(),
});
const write = z.object({ name: z.string().trim().min(1).max(80), timezone: timeZone, preferences }).strict();
const defaults = {theme:"system", solid:false, daily_digest:false, locale:"tr"} as const;

export const GET = route(async () => {
  const session = await requireSession();
  if (session.mode === "demo") return NextResponse.json(demoState(session.user.id, ({profile}) => ({
    user: session.user, preferences: {...defaults, ...profile.preferences}, digest: null,
  })));
  const {db,user} = session;
  const [profile, digest] = await Promise.all([
    db.from("profiles").select("preferences").eq("user_id",user.id).maybeSingle(),
    db.from("daily_digests").select("day,content").eq("user_id",user.id).order("day",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if (profile.error) databaseError(profile.error);
  if (digest.error) databaseError(digest.error);
  return NextResponse.json({user,preferences:{...defaults,...profile.data?.preferences},digest:digest.data});
});

export const POST = route(async request => {
  const session = await requireSession();
  const parsed = write.safeParse(await readJson(request));
  if (!parsed.success) fail(400,"Profil alanlarını ve saat dilimini kontrol et.");
  const {name,timezone,preferences: prefs} = parsed.data;
  if (session.mode === "demo") {
    demoState(session.user.id, state => { state.profile = { id: state.profile.id, name, timezone, preferences: prefs }; });
  } else {
    const result = await session.db.rpc("update_profile", {p_display_name:name,p_timezone:timezone,p_preferences:prefs});
    if (result.error) databaseError(result.error);
  }
  return NextResponse.json({ok:true});
});
