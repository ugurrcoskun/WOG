import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { demoState } from "@/lib/server/demo";
import { databaseError, fail, readJson, route } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { listWorkspaces, scopedWorkspace } from "@/lib/server/workspaces";
import { uuid } from "@/lib/shared/model";

const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(2).max(60) }),
  z.object({ action: z.literal("invite"), workspace_id: uuid, email: z.email().max(254), role: z.enum(["admin","member","viewer"]) }),
  z.object({ action: z.literal("accept"), token: z.string().trim().min(22).max(160) }),
  z.object({ action: z.literal("leave"), workspace_id: uuid }),
  z.object({ action: z.literal("revoke"), workspace_id: uuid, user_id: uuid }),
  z.object({ action: z.literal("role"), workspace_id: uuid, user_id: uuid, role: z.enum(["owner","admin","member","viewer"]) }),
  z.object({ action: z.literal("revoke_invite"), workspace_id: uuid, invite_id: uuid }),
]);

export const GET = route(async (request) => {
  const session = await requireSession();
  const memberScope = new URL(request.url).searchParams.get("members");
  if (memberScope) {
    if (!uuid.safeParse(memberScope).success) fail(400, "Alan kimliği geçersiz.");
    const scope = await scopedWorkspace(session, memberScope);
    if (session.mode === "demo" || scope.type === "personal") {
      return NextResponse.json({
        members: [{ user_id: session.user.id, role: scope.role, state: "active", display_name: session.user.name }],
        invites: [],
      });
    }
    const { db } = session;
    const members = await db.rpc("team_members", { p_workspace_id: scope.id });
    if (members.error) databaseError(members.error);
    const invites = ["owner", "admin"].includes(scope.role)
      ? await db.from("workspace_invites").select("id,normalized_email,role,expires_at,accepted_at,revoked_at")
        .eq("workspace_id", scope.id).order("created_at", { ascending: false })
      : { data: [], error: null };
    if (invites.error) databaseError(invites.error);
    return NextResponse.json({ members: (members.data ?? []).map((m: object) => ({...m, state:"active"})), invites: invites.data });
  }

  let workspaces = await listWorkspaces(session);
  if (session.mode === "supabase" && !workspaces.some(w => w.type === "personal")) {
    const result = await session.db.rpc("ensure_personal_workspace");
    if (result.error) databaseError(result.error);
    workspaces = await listWorkspaces(session);
  }
  return NextResponse.json({ user: session.user, workspaces });
});

export const POST = route(async (request) => {
  const session = await requireSession();
  const parsed = actions.safeParse(await readJson(request));
  if (!parsed.success) fail(400, "Çalışma alanı işlemi geçersiz.");
  const input = parsed.data;

  if (session.mode === "demo") {
    if (input.action !== "create") fail(409, "Davet ve üye yönetimi için Supabase oturumu açın.");
    const entry = demoState(session.user.id, state => {
      const workspace = { id: randomUUID(), name: input.name, type: "team", role: "owner" } as const;
      state.workspaces.push(workspace);
      return workspace;
    });
    return NextResponse.json({ id: entry.id, workspace_id: entry.id }, {status: 201});
  }

  const { db, user } = session;
  if ("workspace_id" in input) await scopedWorkspace(session, input.workspace_id);
  const rpc = (() => {
    switch (input.action) {
      case "create": return db.rpc("create_team", { p_name: input.name });
      case "accept": return db.rpc("accept_invite", { p_token: input.token });
      case "invite": return db.rpc("invite_member", { p_workspace_id: input.workspace_id, p_email: input.email, p_role: input.role });
      case "leave": return db.rpc("set_member_role", { p_workspace_id: input.workspace_id, p_user_id: user.id, p_role: "revoked" });
      case "revoke": return db.rpc("set_member_role", { p_workspace_id: input.workspace_id, p_user_id: input.user_id, p_role: "revoked" });
      case "role": return db.rpc("set_member_role", { p_workspace_id: input.workspace_id, p_user_id: input.user_id, p_role: input.role });
      case "revoke_invite": return db.rpc("revoke_invite", { p_invite_id: input.invite_id });
    }
  })();
  if (input.action === "revoke_invite") {
    const invite = await db.from("workspace_invites").select("id")
      .eq("id", input.invite_id).eq("workspace_id", input.workspace_id).maybeSingle();
    if (invite.error) databaseError(invite.error);
    if (!invite.data) fail(404, "Bu alanda davet bulunamadı.");
  }
  const result = await rpc;
  if (result.error) databaseError(result.error);
  if (input.action === "invite") return NextResponse.json(result.data, { status: 201 });
  if (input.action === "create" || input.action === "accept") {
    return NextResponse.json({ id: result.data, workspace_id: result.data });
  }
  return NextResponse.json({ ok: true });
});
