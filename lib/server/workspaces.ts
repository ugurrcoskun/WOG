import { demoState } from "./demo";
import { databaseError, fail } from "./http";
import type { Session } from "./session";
import type { Role, Workspace } from "@/lib/shared/model";

export async function listWorkspaces(session: Session): Promise<Workspace[]> {
  if (session.mode === "demo") return demoState(session.user.id, ({workspaces}) => workspaces);
  const { db, user } = session;
  const { data, error } = await db.from("workspace_members")
    .select("role,workspaces!inner(id,name,type,archived_at)").eq("user_id", user.id)
    .eq("state", "active").is("workspaces.archived_at", null);
  if (error) databaseError(error);
  return (data as unknown as Array<{role:Role;workspaces:Omit<Workspace,"role">}>)
    .map(({role,workspaces}) => ({ id: workspaces.id, name: workspaces.name, type: workspaces.type, role }))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, "tr"));
}

export async function scopedWorkspace(session: Session, id: string, write = false) {
  const scope = (await listWorkspaces(session)).find(item => item.id === id);
  if (!scope) fail(404, "Çalışma alanı bulunamadı.");
  if (write && scope.role === "viewer") fail(403, "Bu alan için düzenleme yetkiniz yok.", "forbidden");
  return scope;
}
