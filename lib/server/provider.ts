import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { adminConfigured, adminDb } from "./admin";
import { databaseError, fail } from "./http";
import type { Session } from "./session";

export const aiProviders = z.enum(["openai", "anthropic", "gemini", "openrouter"]);
export type AIProvider = z.infer<typeof aiProviders>;
export type Message = { role: "user" | "assistant"; content: string };

function keyMaterial() {
  const key = Buffer.from(process.env.APP_ENCRYPTION_KEY ?? "", "base64");
  if (key.length !== 32) fail(503, "API anahtarı kasası yapılandırılmadı.");
  return key;
}

export function providersEnabled(session: Session) {
  return session.mode === "supabase" && adminConfigured() &&
    Buffer.from(process.env.APP_ENCRYPTION_KEY ?? "", "base64").length === 32;
}

function encrypt(secret: string, context: string) {
  const nonce = randomBytes(12);
  const enc = createCipheriv("aes-256-gcm", keyMaterial(), nonce);
  enc.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([enc.update(secret, "utf8"), enc.final()]);
  return ["v1", nonce.toString("base64url"), enc.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

function decrypt(value: string, context: string) {
  const [version, nonce, tag, content] = value.split(".");
  if (version !== "v1" || !nonce || !tag || !content) fail(503, "Anahtar kasası sürümü desteklenmiyor.");
  try {
    const dec = createDecipheriv("aes-256-gcm", keyMaterial(), Buffer.from(nonce, "base64url"));
    dec.setAAD(Buffer.from(context));
    dec.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([dec.update(Buffer.from(content, "base64url")), dec.final()]).toString("utf8");
  } catch {
    fail(503, "Kayıtlı API anahtarı açılamadı.");
  }
}

export async function providerList(session: Session) {
  if (!providersEnabled(session)) return { configurable: false, connections: [] };
  const db = adminDb();
  const month = new Date().toISOString().slice(0, 7) + "-01";
  const [rows, usage] = await Promise.all([
    db.from("ai_providers").select("provider,model,monthly_limit,updated_at").eq("user_id", session.user.id),
    db.from("ai_usage").select("provider,attempts").eq("user_id", session.user.id).eq("month", month),
  ]);
  if (rows.error) databaseError(rows.error);
  if (usage.error) databaseError(usage.error);
  return { configurable: true, connections: rows.data.map(row => ({
    ...row, used: usage.data.find(item => item.provider === row.provider)?.attempts ?? 0,
  })) };
}

export async function saveProvider(session: Session,
  input: {provider: AIProvider; model: string; api_key?: string; monthly_limit: number}) {
  if (!providersEnabled(session)) fail(503, "API anahtarı kasası yapılandırılmadı.");
  const { provider, model, api_key, monthly_limit } = input;
  const db = adminDb();
  const user_id = session.user.id;
  const values = { model, monthly_limit, updated_at: new Date().toISOString() };
  if (!api_key) {
    const result = await db.from("ai_providers").update(values).eq("user_id", user_id).eq("provider", provider)
      .select("provider").maybeSingle();
    if (result.error) databaseError(result.error);
    if (!result.data) fail(422, "Önce bu sağlayıcının API anahtarını girin.");
    return;
  }
  const result = await db.from("ai_providers").upsert({
    ...values, user_id, provider, encrypted_key: encrypt(api_key, user_id + ":" + provider),
  });
  if (result.error) databaseError(result.error);
}

export async function removeProvider(session: Session, provider: AIProvider) {
  if (!providersEnabled(session)) fail(503, "API anahtarı kasası yapılandırılmadı.");
  const result = await adminDb().from("ai_providers").delete().eq("user_id", session.user.id).eq("provider", provider);
  if (result.error) databaseError(result.error);
}

export async function claimProvider(session: Session, provider: AIProvider) {
  if (!providersEnabled(session)) fail(503, "AI bağlantısı bu ortamda kapalı.");
  const user = session.user.id;
  const db = adminDb();
  const result = await db.from("ai_providers").select("model,encrypted_key")
    .eq("user_id", user).eq("provider", provider).maybeSingle();
  if (result.error) databaseError(result.error);
  if (!result.data) fail(412, "Bu sağlayıcı için bir API anahtarı ekleyin.");
  const secret = decrypt(result.data.encrypted_key, user + ":" + provider);
  const claim = await db.rpc("claim_ai_usage", { p_user: user, p_provider: provider });
  if (claim.error) databaseError(claim.error);
  if (!claim.data) fail(429, "Bu sağlayıcı için aylık istek sınırına ulaştın.");
  return { secret, model: String(result.data.model) };
}

const endpoints = {
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

export async function providerChat(
  session: Session, provider: AIProvider, system: string, messages: Message[],
): Promise<{ content: string; model: string }> {
  const { model, secret } = await claimProvider(session, provider);
  const headers = new Headers({"Content-Type": "application/json"});
  const anthropic = provider === "anthropic";
  if (anthropic) {
    headers.set("x-api-key", secret);
    headers.set("anthropic-version", "2023-06-01");
  } else headers.set("Authorization", "Bearer " + secret);
  const body = anthropic
    ? {model, system, messages, max_tokens: 800}
    : {model, messages: [{role:"system",content:system}, ...messages],
      ...(provider === "openai" ? {max_completion_tokens: 800} : {max_tokens: 800})};

  let response: Response;
  try {
    response = await fetch(endpoints[provider], {
      method:"POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000),
      cache:"no-store", redirect: "error",
    });
  } catch {
    fail(502, "Model sağlayıcısına ulaşılamadı.");
  }
  if (!response.ok) fail(502, "Sağlayıcı isteği kabul etmedi. Anahtar, model ve kullanım limitini kontrol et.");
  const result = await response.json();
  const content: unknown = anthropic ? result.content?.find((item: {type:string}) => item.type === "text")?.text
    : result.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) fail(502, "Sağlayıcı metin döndürmedi.");
  return { model, content: content.trim().slice(0, 24_000) };
}
