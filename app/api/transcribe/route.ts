import { NextResponse } from "next/server";
import { fail, route } from "@/lib/server/http";
import { claimProvider } from "@/lib/server/provider";
import { requireSession } from "@/lib/server/session";

export const maxDuration = 45;
const formats = new Map([
  ["audio/webm", "webm"], ["audio/mp4", "m4a"], ["audio/mpeg","mp3"],
  ["audio/wav", "wav"], ["audio/ogg", "ogg"],
]);

export const POST = route(async request => {
  const session = await requireSession();
  if (session.mode === "demo") fail(409, "Demoda transkripti yazabilir veya yapıştırabilirsin.");
  if (Number(request.headers.get("content-length")) > 4_200_000) fail(413, "Ses dosyası çok büyük.");
  const data = await request.formData().catch(() => fail(400, "Ses dosyası okunamadı."));
  const audio = data.get("audio");
  if (!(audio instanceof File) || !audio.size || audio.size > 4_000_000) fail(400,"Ses dosyası 4 MB altında olmalı.");
  const format = formats.get(audio.type.split(";")[0]);
  if (!format) fail(415,"Bu ses kaydı biçimi desteklenmiyor.");
  const {secret} = await claimProvider(session,"openai");
  const payload = new FormData();
  payload.append("file",audio,"recording." + format);
  payload.append("model",process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method:"POST", headers:{Authorization:"Bearer " + secret}, body:payload, signal:AbortSignal.timeout(30_000),
    redirect:"error",cache:"no-store",
  }).catch(() => fail(502,"Transkripsiyon sağlayıcısına ulaşılamadı."));
  if (!response.ok) fail(502,"Ses çözümlenemedi. OpenAI anahtarını ve kullanım sınırını kontrol et.");
  const outcome = await response.json();
  if (typeof outcome.text !== "string" || !outcome.text.trim()) fail(422,"Kayıtta metin bulunamadı.");
  return NextResponse.json({text:outcome.text.trim().slice(0,6000)});
});
