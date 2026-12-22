import { NextResponse } from "next/server";
import { z } from "zod";
import { uuid } from "@/lib/shared/model";
import { databaseError,fail,route } from "@/lib/server/http";
import { getRecords } from "@/lib/server/records";
import { requireSession } from "@/lib/server/session";
import { scopedWorkspace } from "@/lib/server/workspaces";

export const GET=route(async request=>{
  const session=await requireSession();
  const target=z.object({workspace:uuid,record:uuid}).safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if(!target.success)fail(400,"Çalışma alanını ve kaydı seçin.");
  const scope=await scopedWorkspace(session,target.data.workspace);
  const records=await getRecords(session,scope.id);
  const record=records.find(r=>r.id===target.data.record);
  if(!record)fail(404,"Kayıt bulunamadı.");
  const related=records.filter(r=>[r.project_id,r.application_id,r.opportunity_id].includes(record.id));
  if(session.mode==="demo" || record.kind!=="application")return NextResponse.json({record,related,history:[]});
  const result=await session.db.from("application_events").select("id,old_status,new_status,event_at")
    .eq("workspace_id",scope.id).eq("application_id",record.id).order("event_at",{ascending:false}).limit(100);
  if(result.error)databaseError(result.error);
  return NextResponse.json({record,related,history:result.data});
});
