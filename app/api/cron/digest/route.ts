import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/server/admin";
import { databaseError, fail, route } from "@/lib/server/http";

export const GET = route(async request => {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("Authorization") ?? "");
  const expected = Buffer.from("Bearer " + (secret ?? ""));
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual,expected)) fail(401, "Yetkisiz istek.");
  const result = await adminDb().rpc("refresh_daily_digests");
  if (result.error) databaseError(result.error);
  return NextResponse.json({ generated: result.data });
});
