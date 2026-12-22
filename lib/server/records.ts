import { createHash, randomUUID } from "node:crypto";
import { demoState, demoWorkspace, validateDemoRecord } from "./demo";
import { databaseError, fail } from "./http";
import type { Session } from "./session";
import { scopedWorkspace } from "./workspaces";
import { type Entry, type RecordFields } from "@/lib/shared/model";

export type RecordWrite = Partial<RecordFields> & {
  workspace_id: string; id?: string; revision?: number; request_id?: string;
  allow_overlap?: boolean; confirmed?: boolean;
};

export async function getRecords(session: Session, workspaceId: string): Promise<Entry[]> {
  await scopedWorkspace(session, workspaceId);
  if (session.mode === "demo") {
    return demoState(session.user.id, state => state.records.filter(r => r.workspace_id === workspaceId));
  }

  const rows: Entry[] = [];
  for (let offset = 0; ; offset += 250) {
    const result = await session.db.from("records").select("*").eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false }).order("id").range(offset, offset + 249);
    if (result.error) databaseError(result.error);
    rows.push(...result.data as Entry[]);
    if (result.data.length < 250) return rows;
  }
}

const template: Omit<RecordFields, "kind" | "title" | "timezone"> = {
  body: "", status: "active", starts_at: null, ends_at: null, due_at: null,
  url: null, project_id: null, assignee_user_id: null, data: {},
};

export async function saveRecord(session: Session, input: RecordWrite) {
  const { workspace_id, id, revision, request_id, allow_overlap, confirmed, ...fields } = input;
  await scopedWorkspace(session, workspace_id, true);
  if (session.mode === "demo") {
    return demoState(session.user.id, state => {
      demoWorkspace(state, workspace_id, true);
      const key = request_id && workspace_id + ":" + request_id;
      const fingerprint = createHash("sha256").update(JSON.stringify([id, revision, fields])).digest("hex");
      const receipt = key ? state.receipts[key] : undefined;
      if (receipt) {
        const receiptId = typeof receipt === "string" ? receipt : receipt.id;
        const repeat = state.records.find(r => r.id === receiptId && r.workspace_id === workspace_id);
        if (typeof receipt !== "string" && receipt.fingerprint !== fingerprint) fail(400, "İstek kimliği daha önce kullanıldı.");
        if (!repeat || (typeof receipt !== "string" && receipt.revision !== repeat.revision)) {
          return { status: "stale", record: null };
        }
        return { status: typeof receipt === "string" ? "created" : receipt.status, record: repeat, replayed: true };
      }

      const current = id ? state.records.find(r => r.id === id && r.workspace_id === workspace_id) : undefined;
      if (id && !current) fail(404, "Kayıt bulunamadı.");
      if (current && revision !== current.revision) fail(409, "Kayıt değişti. Yenileyip tekrar deneyin.", "stale");
      if (current && fields.kind && current.kind !== fields.kind) fail(400, "Kayıt türü değiştirilemez.");
      const content = {
        ...template, timezone: session.user.timezone,
        ...(fields.kind === "application" ? {status:"drafting"} : {}), ...current, ...fields,
      } as RecordFields;
      validateDemoRecord(state, workspace_id, content, current, Boolean(allow_overlap), Boolean(confirmed));
      const now = new Date().toISOString();
      const record: Entry = {
        ...content, id: current?.id ?? randomUUID(), workspace_id, created_by: current?.created_by ?? session.user.id,
        revision: current ? current.revision + 1 : 1, created_at: current?.created_at ?? now, updated_at: now,
      };
      if (current) state.records[state.records.indexOf(current)] = record;
      else state.records.unshift(record);
      const status = current ? "updated" : "created";
      if (key) state.receipts[key] = {id:record.id,revision:record.revision,status,fingerprint};
      return { status, record };
    });
  }

  const { db } = session;
  const result = await db.rpc("save_record", {
    p_workspace_id: workspace_id, p_record: fields, p_request_id: request_id ?? randomUUID(),
    p_record_id: id ?? null, p_revision: revision ?? null, p_allow_conflict: allow_overlap ?? false,
    p_confirm_submitted: confirmed ?? false,
  });
  if (result.error) databaseError(result.error);
  return result.data as { status: string; record: Entry | null; replayed?: boolean };
}

export async function deleteRecord(session: Session, workspace: string, id: string, revision: number) {
  await scopedWorkspace(session, workspace, true);
  if (session.mode === "demo") {
    return demoState(session.user.id, state => {
      const index = state.records.findIndex(r => r.workspace_id === workspace && r.id === id);
      if (index < 0) fail(404, "Kayıt bulunamadı.");
      if (state.records[index].revision !== revision) return "stale";
      if (state.records.some(record => record.workspace_id === workspace &&
          [record.project_id,record.application_id,record.opportunity_id].includes(id))) {
        fail(409, "Bu projeye bağlı kayıtlar var.");
      }
      state.records.splice(index, 1);
      return "deleted";
    });
  }
  const result = await session.db.rpc("delete_record", { p_workspace_id: workspace, p_record_id: id, p_revision: revision });
  if (result.error) databaseError(result.error);
  return String(result.data.status);
}
