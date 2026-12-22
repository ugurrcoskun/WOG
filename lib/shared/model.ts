import { z } from "zod";

export const kinds = ["event", "task", "note", "capture", "project", "application", "opportunity"] as const;
export const uuid = z.uuid();
export const roles = ["owner", "admin", "member", "viewer"] as const;
export type Role = typeof roles[number];
export type Workspace = { id: string; name: string; type: "personal" | "team"; role: Role };
export type User = { id: string; name: string; timezone: string };
export type EntryKind = typeof kinds[number];

export const applicationStates = [
  "discovered", "researching", "drafting", "ready", "submitted", "awaiting_response",
  "interview", "accepted", "rejected", "withdrawn", "archived", "unknown",
] as const;

export const timeZone = z.string().max(100).refine((zone) => {
  try {
    new Intl.DateTimeFormat("tr-TR", { timeZone: zone });
    return zone.length > 0;
  } catch {
    return false;
  }
}, "Geçerli bir saat dilimi girin.");
const timestamp = z.iso.datetime({ offset: true }).nullable();
const webUrl = z.url({ protocol: /^https?$/ });

export const recordFields = z.object({
  kind: z.enum(kinds),
  title: z.string().trim().min(1).max(180),
  body: z.string().max(32_000),
  status: z.string().max(32),
  starts_at: timestamp,
  ends_at: timestamp,
  due_at: timestamp,
  timezone: timeZone,
  url: webUrl.max(2048).nullable(),
  project_id: uuid.nullable(),
  assignee_user_id: uuid.nullable(),
  application_id: uuid.nullable().optional(),
  opportunity_id: uuid.nullable().optional(),
  data: z.record(z.string(), z.unknown()).refine((data) => JSON.stringify(data).length <= 30_000),
});
export type RecordFields = z.infer<typeof recordFields>;
export type Entry = RecordFields & {
  id: string;
  workspace_id: string;
  created_by: string;
  calendar_id?: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};

export const sectionForKind: Record<EntryKind, string> = {
  event: "calendar", task: "tasks", note: "notes", capture: "inbox", project: "projects",
  application: "applications", opportunity: "opportunities",
};
