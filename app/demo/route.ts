import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { demoAvailable, demoState } from "@/lib/server/demo";
import { fail, route } from "@/lib/server/http";
import { demoCookie } from "@/lib/server/session";

export const POST = route(request => {
  if (!demoAvailable()) fail(404, "Demo bu ortamda kapalı.");
  const id = randomUUID();
  demoState(id, () => undefined);
  const url = new URL(request.url);
  const next = url.searchParams.get("next");
  const destination = next === "applications" ? "/applications" : next === "archive" ? "/archive" : "/today";
  const response = new NextResponse(null, { status: 303, headers: { Location: destination } });
  response.cookies.set(demoCookie, id, {
    httpOnly: true, secure: url.protocol === "https:", sameSite: "strict", path: "/", maxAge: 7 * 24 * 3600,
  });
  return response;
});
