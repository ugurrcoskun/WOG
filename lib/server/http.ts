import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly details?: Record<string, unknown>) {
    super(message);
  }
}

export function fail(status: number, message: string, code?: string, details?: Record<string, unknown>): never {
  throw new HttpError(status, message, code, details);
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const knownUrl = new URL(request.url);
  if (origin === knownUrl.origin) return;
  let caller: URL;
  try {
    caller = new URL(origin ?? "");
  } catch {
    fail(403, "Bu isteğin kaynağı doğrulanamadı.");
  }
  // Next can normalize localhost aliases in Request.url. The HTTP Host header
  // preserves the host the browser used. Browser code cannot set Host directly.
  if (origin !== caller.origin || caller.host !== request.headers.get("host")?.toLowerCase() ||
      caller.protocol !== knownUrl.protocol) {
    fail(403, "Bu isteğin kaynağı doğrulanamadı.");
  }
}

export function route<C = unknown>(handle: (request: Request, context: C) => Promise<Response> | Response) {
  return async (request: Request, context: C) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) requireSameOrigin(request);
      const response = await handle(request, context);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json({ error: error.message, code: error.code, ...error.details }, { status: error.status });
      }
      return NextResponse.json({ error: "İşlem tamamlanamadı. Tekrar deneyin." }, { status: 500 });
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    fail(415, "JSON veri bekleniyordu.");
  }
  const body = await request.text();
  if (body.length > 100_000) fail(413, "İstek izin verilen boyutu aşıyor.");
  try {
    return JSON.parse(body);
  } catch {
    fail(400, "İstek okunamadı.");
  }
}

export function databaseError(error: { code?: string; message?: string }): never {
  if (error.code === "42501") fail(403, "Bu işlem için yetkiniz yok.", "forbidden");
  if (error.code === "23505") fail(409, "Bu kayıt zaten var.", "duplicate");
  if (error.code === "23503") fail(422, "Bağlı kayıt seçili çalışma alanında bulunamadı.");
  if (["22023", "23514", "22P02", "P0001"].includes(error.code ?? "")) {
    fail(422, "İstek seçili çalışma alanı için geçerli değil.");
  }
  fail(500, "Veritabanı işlemi tamamlanamadı.");
}
