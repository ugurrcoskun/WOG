import { z } from "zod";
import { DateTime } from "luxon";
import { kinds, uuid } from "@/lib/shared/model";
import { fail, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { getRecords } from "@/lib/server/records";
import { scopedWorkspace } from "@/lib/server/workspaces";

const fields=z.object({workspace:uuid,format:z.enum(["json","csv","ics"]),kind:z.enum(kinds).optional()});
const csv=(value:unknown)=>{
  const input=String(value ?? "");
  const safe=/^[\s]*[=+\-@]/u.test(input) ? "'"+input : input;
  return '"'+safe.replaceAll('"','""')+'"';
};
const ics=(value:string)=>value.replaceAll("\\","\\\\").replace(/\r?\n/g,"\\n").replaceAll(",","\\,").replaceAll(";","\\;");
const icsDate=(value:string)=>DateTime.fromISO(value).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
function icsFold(line:string){
  const encoder=new TextEncoder();
  let current="";
  let length=0;
  const parts:string[]=[];
  for(const char of line){
    const bytes=encoder.encode(char).length;
    if(length+bytes>75){parts.push(current);current=" ";length=1;}
    current+=char;length+=bytes;
  }
  return [...parts,current].join("\r\n");
}

export const GET=route(async request=>{
  const session=await requireSession();
  const options=fields.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if(!options.success)fail(400,"Çalışma alanını ve dosya biçimini seçin.");
  const {workspace,format,kind}=options.data;
  const scope=await scopedWorkspace(session,workspace);
  const records=(await getRecords(session,workspace)).filter(record=>!kind || record.kind===kind);
  const now=new Date().toISOString();
  const body=(()=>{
    if(format==="json")return JSON.stringify({version:1,exported_at:now,workspace:{name:scope.name,type:scope.type},records},null,2);
    if(format==="csv"){
      const columns=["kind","title","status","due_at","starts_at","ends_at","timezone","url"] as const;
      return "\ufeff"+[columns.join(","),...records.map(record=>columns.map(column=>csv(record[column])).join(","))].join("\r\n");
    }
    const rows=records.flatMap(record=>record.kind==="event" && record.starts_at && record.ends_at ? [
      "BEGIN:VEVENT","UID:"+record.id+"@wog","DTSTAMP:"+icsDate(now),"DTSTART:"+icsDate(record.starts_at),
      "DTEND:"+icsDate(record.ends_at),"SUMMARY:"+ics(record.title),"DESCRIPTION:"+ics(record.body),
      "END:VEVENT",
    ] : []);
    return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//WOG//Calendar//TR","CALSCALE:GREGORIAN",...rows,"END:VCALENDAR",""]
      .map(icsFold).join("\r\n");
  })();
  return new Response(body,{headers:{
    "Content-Type":({json:"application/json",csv:"text/csv",ics:"text/calendar"} as const)[format]+"; charset=utf-8",
    "Content-Disposition":'attachment; filename="wog-'+(kind ?? "workspace")+"."+format+'"',
  }});
});
