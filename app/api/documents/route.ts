import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { uuid } from "@/lib/shared/model";
import { databaseError, fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { scopedWorkspace } from "@/lib/server/workspaces";

const selection = z.object({workspace:uuid,record:uuid});
const fileName = z.string().regex(/^[a-zA-Z0-9._-]{1,180}$/).refine(name=>name!=="." && name!=="..");
const mime = new Set(["application/pdf","image/png","image/jpeg","image/webp","text/plain","text/markdown"]);
type Selection=z.infer<typeof selection>;

async function access(target:Selection,write=false){
  const session=await requireSession();
  if(session.mode==="demo") fail(409,"Yerel demo ortak dosya depolamasına bağlanmaz.");
  const scope=await scopedWorkspace(session,target.workspace,write);
  const result=await session.db.from("records").select("id,created_by,assignee_user_id,kind").eq("workspace_id",scope.id).eq("id",target.record).maybeSingle();
  if(result.error) databaseError(result.error);
  if(!result.data) fail(404,"Kayıt bulunamadı.");
  if(write && scope.role==="member" && result.data.created_by!==session.user.id && result.data.assignee_user_id!==session.user.id)
    fail(403,"Bu kayda dosya ekleme yetkiniz yok.");
  return {bucket:session.db.storage.from("documents"),prefix:scope.id + "/" + target.record};
}

export const GET=route(async request=>{
  const query=new URL(request.url).searchParams;
  const parsed=selection.safeParse(Object.fromEntries(query));
  if(!parsed.success) fail(400,"Çalışma alanı ve kayıt seçin.");
  const {bucket,prefix}=await access(parsed.data);
  const file=query.get("file");
  if(file!==null) {
    if(!fileName.safeParse(file).success) fail(400,"Dosya adı geçersiz.");
    const result=await bucket.download(prefix+"/"+file);
    if(result.error || !result.data) fail(404,"Dosya bulunamadı.");
    return new Response(result.data,{headers:{
      "Content-Type":"application/octet-stream",
      "Content-Disposition":'attachment; filename="'+file.slice(37)+'"',
    }});
  }
  const result=await bucket.list(prefix,{limit:100,sortBy:{column:"created_at",order:"desc"}});
  if(result.error) fail(502,"Depolama dosyaları listelenemedi.");
  return NextResponse.json({files:result.data.filter(file=>file.id && fileName.safeParse(file.name).success).map(file=>({
    name:file.name,label:file.name.slice(37),size:Number(file.metadata?.size ?? 0),
  }))});
});

export const POST=route(async request=>{
  if(Number(request.headers.get("content-length"))>4_200_000) fail(413,"Dosya boyutu 4 MB altında olmalı.");
  const form=await request.formData().catch(()=>fail(400,"Dosya okunamadı."));
  const target=selection.safeParse({workspace:form.get("workspace"),record:form.get("record")});
  const file=form.get("file");
  if(!target.success || !(file instanceof File)) fail(400,"Kayıt ve dosya seçin.");
  if(!mime.has(file.type)) fail(415,"PDF, görsel veya düz metin dosyası seçin.");
  if(!file.size || file.size>4_000_000) fail(413,"Dosya boyutu 4 MB altında olmalı.");
  const {bucket,prefix}=await access(target.data,true);
  const name=randomUUID()+"-"+file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120);
  const result=await bucket.upload(prefix+"/"+name,file,{upsert:false,contentType:file.type,cacheControl:"0"});
  if(result.error) fail(403,"Dosya eklenemedi. Kayıt yetkisini ve depolama limitini kontrol et.");
  return NextResponse.json({name,label:name.slice(37),size:file.size},{status:201});
});

export const DELETE=route(async request=>{
  const input=selection.extend({file:fileName}).strict().safeParse(await readJson(request));
  if(!input.success) fail(400,"Silinecek dosyayı seçin.");
  const {bucket,prefix}=await access(input.data,true);
  const result=await bucket.remove([prefix+"/"+input.data.file]);
  if(result.error || !result.data.length) fail(404,"Dosya silinemedi veya erişilemiyor.");
  return NextResponse.json({ok:true});
});
