import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, readJson, route } from "@/lib/server/http";
import { getRecords, saveRecord } from "@/lib/server/records";
import { requireSession } from "@/lib/server/session";
import { listWorkspaces } from "@/lib/server/workspaces";

const username = z.string().regex(/^[a-zA-Z\d](?:[a-zA-Z\d-]{0,37}[a-zA-Z\d])?$/);
const repository = z.object({
  title:z.string().min(1).max(160),summary:z.string().max(1500),
  url:z.url({protocol:/^https$/,hostname:/^github\.com$/}).refine(url=>/^\/[\w.-]+\/[\w.-]+\/?$/.test(new URL(url).pathname)),
  license:z.string().max(64).nullable(),stars:z.number().int().nonnegative(),updated_at:z.iso.datetime().nullable(),
}).strict();

export const GET = route(async request => {
  await requireSession();
  const query=new URL(request.url).searchParams;
  const user = username.safeParse(query.get("username"));
  const page=z.coerce.number().int().min(1).max(10).safeParse(query.get("page") ?? 1);
  if (!user.success || !page.success) fail(400,"Geçerli bir GitHub kullanıcı adı ve sayfa seç.");
  const response = await fetch("https://api.github.com/users/"+user.data+"/starred?per_page=30&page="+page.data,{
    headers:{Accept:"application/vnd.github+json"},signal:AbortSignal.timeout(8000),
    next:{revalidate:300},redirect:"error",
  }).catch(()=>fail(502,"GitHub’a ulaşılamadı."));
  if (response.status===404) fail(404,"GitHub kullanıcısı bulunamadı.");
  if (response.status===403 || response.status===429) fail(429,"GitHub açık istek sınırına ulaşıldı.");
  if (!response.ok) fail(502,"GitHub verisi alınamadı.");
  const rows:unknown = await response.json();
  if (!Array.isArray(rows)) fail(502,"GitHub beklenmeyen veri döndürdü.");
  const repositories = rows.flatMap(item=>{
    if (!item || typeof item!=="object") return [];
    const parsed=repository.safeParse({title:item.full_name,summary:item.description ?? "",url:item.html_url,
      license:item.license?.spdx_id ?? null,stars:item.stargazers_count,updated_at:item.pushed_at ?? null});
    return parsed.success ? [parsed.data] : [];
  });
  return NextResponse.json({repositories,hasMore:page.data<10 && (response.headers.get("link")?.includes('rel="next"') ?? false)});
});

function stableId(value:string) {
  const hash=createHash("sha256").update(value).digest("hex");
  return hash.slice(0,8)+"-"+hash.slice(8,12)+"-5"+hash.slice(13,16)+"-a"+hash.slice(17,20)+"-"+hash.slice(20,32);
}
export const POST = route(async request=>{
  const session=await requireSession();
  const body=z.object({repository}).strict().safeParse(await readJson(request));
  if(!body.success) fail(400,"Depo verisini kontrol et.");
  const repo=body.data.repository;
  const workspace=(await listWorkspaces(session)).find(w=>w.type==="personal");
  if(!workspace) fail(404,"Kişisel alanı açıp tekrar dene.");
  const url=new URL(repo.url);
  const slug=url.pathname.replace(/\/$/,"");
  const canonical="https://github.com"+slug;
  const existing=(await getRecords(session,workspace.id)).find(r=>
    r.kind==="capture" && r.url?.replace(/\/$/,"").toLowerCase()===canonical.toLowerCase());
  if(existing) return NextResponse.json({status:"duplicate",id:existing.id});
  const result=await saveRecord(session,{kind:"capture",workspace_id:workspace.id,title:repo.title,
    url:"https://github.com"+slug,body:repo.summary,status:"active",request_id:stableId("github:"+slug.toLowerCase()),
    data:{platform:"github",license:repo.license,stars:repo.stars,pushed_at:repo.updated_at}});
  const status=result.replayed ? "duplicate" : result.status;
  if(!result.record || !["created","duplicate"].includes(status)) fail(409,"Bu depo önceden kaydedildi veya değişti.");
  return NextResponse.json({status,id:result.record.id});
});
