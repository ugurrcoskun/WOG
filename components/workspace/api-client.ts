import type {
  RecordDraftFields,
  Role,
  WorkspaceEntry,
  WorkspaceInfo,
  WorkspaceInvite,
  WorkspaceMember,
  WorkspaceUser,
} from "./types";

export class WorkspaceApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly recordId?: string;

  constructor(message: string, status: number, code?: string, recordId?: string) {
    super(message);
    this.name = "WorkspaceApiError";
    this.status = status;
    this.code = code;
    this.recordId = recordId;
  }
}

function makeRequestId(): string | undefined {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return undefined;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    // non-json error fallback
  }

  if (!response.ok) {
    const message =
      typeof payload.error === "string" && payload.error.trim().length > 0
        ? payload.error
        : `İstek tamamlanamadı (${response.status}).`;
    const code = typeof payload.code === "string" ? payload.code : undefined;
    const recordId = typeof payload.id === "string" ? payload.id : undefined;
    throw new WorkspaceApiError(message, response.status, code, recordId);
  }

  return payload as T;
}

function sanitizeRecordFields(fields: Partial<RecordDraftFields>): Partial<RecordDraftFields> {
  const clean: Partial<RecordDraftFields> = {};
  if (fields.kind !== undefined) clean.kind = fields.kind;
  if (fields.title !== undefined) clean.title = fields.title.trim();
  if (fields.body !== undefined) clean.body = fields.body;
  if (fields.status !== undefined) clean.status = fields.status;
  if (fields.starts_at !== undefined) clean.starts_at = fields.starts_at || null;
  if (fields.ends_at !== undefined) clean.ends_at = fields.ends_at || null;
  if (fields.due_at !== undefined) clean.due_at = fields.due_at || null;
  if (fields.timezone !== undefined) clean.timezone = fields.timezone;
  if (fields.url !== undefined) {
    const trimmedUrl = fields.url?.trim() ?? "";
    clean.url = trimmedUrl.length > 0 ? trimmedUrl : null;
  }
  if (fields.project_id !== undefined) clean.project_id = fields.project_id || null;
  if (fields.application_id !== undefined) clean.application_id = fields.application_id || null;
  if (fields.opportunity_id !== undefined) clean.opportunity_id = fields.opportunity_id || null;
  if (fields.assignee_user_id !== undefined) {
    clean.assignee_user_id = fields.assignee_user_id || null;
  }
  if (fields.data !== undefined) clean.data = fields.data;
  return clean;
}

export async function fetchWorkspaceBootstrap(signal?: AbortSignal): Promise<{
  user: WorkspaceUser;
  workspaces: WorkspaceInfo[];
}> {
  const response = await fetch("/api/workspace", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return parseJsonResponse<{ user: WorkspaceUser; workspaces: WorkspaceInfo[] }>(response);
}

export async function fetchWorkspaceRecords(
  workspaceId: string,
  signal?: AbortSignal
): Promise<WorkspaceEntry[]> {
  const response = await fetch(`/api/records?workspace=${encodeURIComponent(workspaceId)}`, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  const data = await parseJsonResponse<{ records: WorkspaceEntry[] }>(response);
  return Array.isArray(data.records) ? data.records : [];
}

export async function createWorkspaceRecord(params: {
  workspace_id: string;
  fields: RecordDraftFields;
  confirmed?: boolean;
  allow_overlap?: boolean;
  request_id?: string;
}): Promise<{ status: string; record: WorkspaceEntry; id: string }> {
  const cleanFields = sanitizeRecordFields(params.fields);
  const requestId = params.request_id ?? makeRequestId();
  const body: Record<string, unknown> = {
    workspace_id: params.workspace_id,
    ...cleanFields,
  };
  if (requestId) body.request_id = requestId;
  if (params.confirmed !== undefined) body.confirmed = params.confirmed;
  if (params.allow_overlap !== undefined) body.allow_overlap = params.allow_overlap;

  const response = await fetch("/api/records", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonResponse<{ status: string; record: WorkspaceEntry; id: string }>(response);
}

export async function updateWorkspaceRecord(params: {
  workspace_id: string;
  id: string;
  revision: number;
  fields: Partial<RecordDraftFields>;
  confirmed?: boolean;
  allow_overlap?: boolean;
  request_id?: string;
}): Promise<{ status: string; record: WorkspaceEntry; id: string }> {
  const cleanFields = sanitizeRecordFields(params.fields);
  const requestId = params.request_id ?? makeRequestId();
  const body: Record<string, unknown> = {
    workspace_id: params.workspace_id,
    id: params.id,
    revision: params.revision,
    ...cleanFields,
  };
  if (requestId) body.request_id = requestId;
  if (params.confirmed !== undefined) body.confirmed = params.confirmed;
  if (params.allow_overlap !== undefined) body.allow_overlap = params.allow_overlap;

  const response = await fetch("/api/records", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonResponse<{ status: string; record: WorkspaceEntry; id: string }>(response);
}

export async function deleteWorkspaceRecord(params: {
  workspace_id: string;
  id: string;
  revision: number;
}): Promise<{ ok: boolean }> {
  const response = await fetch("/api/records", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      workspace_id: params.workspace_id,
      id: params.id,
      revision: params.revision,
    }),
  });
  return parseJsonResponse<{ ok: boolean }>(response);
}

export async function fetchWorkspaceMembers(
  workspaceId: string,
  signal?: AbortSignal
): Promise<{ members: WorkspaceMember[]; invites: WorkspaceInvite[] }> {
  const response = await fetch(`/api/workspace?members=${encodeURIComponent(workspaceId)}`, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  const data = await parseJsonResponse<{
    members?: WorkspaceMember[];
    invites?: WorkspaceInvite[];
  }>(response);
  return {
    members: Array.isArray(data.members) ? data.members : [],
    invites: Array.isArray(data.invites) ? data.invites : [],
  };
}

export type WorkspaceMutationAction =
  | { action: "create"; name: string }
  | { action: "accept"; token: string }
  | { action: "invite"; workspace_id: string; email: string; role: "admin" | "member" | "viewer" }
  | { action: "revoke"; workspace_id: string; user_id: string }
  | { action: "leave"; workspace_id: string }
  | { action: "role"; workspace_id: string; user_id: string; role: Role }
  | { action: "revoke_invite"; workspace_id: string; invite_id: string };

export async function mutateWorkspace(
  payload: WorkspaceMutationAction
): Promise<Record<string, unknown>> {
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<Record<string, unknown>>(response);
}
