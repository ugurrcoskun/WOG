import { NextResponse } from "next/server";
import { z } from "zod";
import { uuid } from "@/lib/shared/model";
import { databaseError, fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { scopedWorkspace } from "@/lib/server/workspaces";

export const GET=route(async request=>{
  const session=await requireSession();
  const workspace=uuid.safeParse(new URL(request.url).searchParams.get("workspace"));
  if(!workspace.success) fail(400,"Ekip çalışma alanı seçin.");
  const scope=await scopedWorkspace(session,workspace.data);
  if(scope.type!=="team") fail(422,"Ekip çalışma alanı seçin.");
  if(session.mode==="demo") return NextResponse.json({available:false,visibility:"none"});
  const result=await session.db.from("calendar_sharing_preferences").select("visibility")
    .eq("workspace_id",scope.id).eq("owner_user_id",session.user.id).maybeSingle();
  if(result.error) databaseError(result.error);
  return NextResponse.json({available:true,visibility:result.data?.visibility ?? "none"});
});

export const POST=route(async request=>{
  const session=await requireSession();
  if(session.mode==="demo") fail(409,"Gerçek ekip üyeliği gerekiyor.");
  const input=z.object({workspace:uuid,visibility:z.enum(["none","free_busy"])}).strict().safeParse(await readJson(request));
  if(!input.success) fail(400,"Paylaşım tercihini kontrol et.");
  const scope=await scopedWorkspace(session,input.data.workspace);
  if(scope.type!=="team") fail(422,"Ekip çalışma alanı seçin.");
  const result=await session.db.rpc("set_calendar_sharing",{p_workspace_id:scope.id,p_visibility:input.data.visibility});
  if(result.error) databaseError(result.error);
  return NextResponse.json({ok:true});
});
