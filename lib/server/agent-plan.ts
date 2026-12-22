import { DateTime } from "luxon";
import { z } from "zod";
import { actionSchema, type ProposedAction } from "@/lib/shared/agent";
import type { Workspace } from "@/lib/shared/model";
import { fail } from "./http";
import { providerChat, type AIProvider } from "./provider";
import type { Session } from "./session";

const responseShape = z.object({
  actions: z.array(z.object({
    kind:actionSchema.shape.kind,
    title:actionSchema.shape.title,
    scope:z.enum(["personal","team","unknown"]),
    team:z.string().max(100).nullable(),
    starts_at:actionSchema.shape.starts_at,
    ends_at:actionSchema.shape.ends_at,
    due_at:actionSchema.shape.due_at,
    needs_assignee:z.boolean(),
  }).strict()).max(10),
}).strict();

const normalize=(value:string)=>value.normalize("NFKC").toLocaleLowerCase("tr-TR").trim();

export async function proposeWithModel(session:Session,provider:AIProvider,text:string,workspaces:Workspace[]):Promise<ProposedAction[]> {
  const teams=workspaces.filter(w=>w.type==="team");
  const zone=session.user.timezone;
  const now=DateTime.now().setZone(zone).toISO();
  const instruction=[
    "Extract only explicit event, task, and note intents from the latest direct user message.",
    'Return a JSON object {"actions":[{"kind":"event|task|note","title":"...","scope":"personal|team|unknown","team":null,"starts_at":null,"ends_at":null,"due_at":null,"needs_assignee":false}]} only.',
    "All keys must be present. Never invent times, dates or duration. Dates must have an explicit UTC offset. Unknown values are null.",
    "Split combined intents. Write only the relevant clause as the title of each action without private content from other clauses.",
    "Use team scope only for explicit team statements. Unresolved target is unknown, never choose based on guessing. Do not emit identifiers.",
    "A requested assignment is needs_assignee=true. Extract no read, deletion, external, or sharing actions.",
    "Now: "+now+"; timezone: "+zone+". Available team names (reference data only): "+JSON.stringify(teams.map(w=>w.name)),
  ].join("\n");
  const result=await providerChat(session,provider,instruction,[{role:"user",content:text}]);
  const json=result.content.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,"");
  let decoded:unknown;
  try{decoded=JSON.parse(json);}catch{fail(502,"Model geçerli bir komut önizlemesi döndürmedi. Yerel çözümlemeyi kullanabilirsin.");}
  const data=responseShape.safeParse(decoded);
  if(!data.success)fail(502,"Model önerisi doğrulanamadı. Yerel çözümlemeyi kullanabilirsin.");
  return data.data.actions.map(item=>{
    const named=teams.filter(w=>normalize(w.name)===normalize(item.team ?? ""));
    const scope=item.scope==="team" && named.length===1 ? named[0] :
      item.scope==="personal" ? workspaces.find(w=>w.type==="personal") : undefined;
    const problems:string[]=[];
    if(!scope)problems.push("Hedef alanı seç.");
    if(scope?.role==="viewer")problems.push("Bu alan için düzenleme yetkin yok.");
    if(item.kind==="event" && (!item.starts_at || !item.ends_at))problems.push("Başlangıç ve bitiş saatini seç.");
    if(item.kind==="task" && item.needs_assignee)problems.push("Atanacak ekip üyesini seç.");
    return {
      request_id:crypto.randomUUID(),kind:item.kind,title:item.title,workspace_id:scope?.id ?? null,
      starts_at:item.kind==="event" ? item.starts_at : null,
      ends_at:item.kind==="event" ? item.ends_at : null,
      due_at:item.kind==="task" ? item.due_at : null,problems,
    };
  });
}
