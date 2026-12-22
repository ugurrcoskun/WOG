import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DateTime } from "luxon";
import { fail } from "./http";
import type { Entry, RecordFields, Role, User, Workspace } from "@/lib/shared/model";

type Invite = {
  id: string; workspace_id: string; normalized_email: string; role: Role;
  expires_at: string; accepted_at: string | null; revoked_at: string | null;
};
export type DemoState = {
  profile: User & { preferences: Record<string, unknown> };
  workspaces: Workspace[];
  records: Entry[];
  invites: Invite[];
  receipts: Record<string, string | { id: string; revision: number; status: string; fingerprint: string }>;
};

let database: DatabaseSync | undefined;

export function demoAvailable() {
  return !process.env.VERCEL && (process.env.WOG_DEMO_ENABLED === "1" ||
    (process.env.NODE_ENV === "development" && process.env.WOG_DEMO_ENABLED !== "0"));
}

export function withDemoFeature<T, R>(userId: string, feature: string, initial: () => T, mutate: (value: T) => R): R {
  if (!demoAvailable()) fail(404, "Demo bu ortamda kapalı.");
  if (!database) {
    const path = process.env.WOG_DEMO_DB || join(tmpdir(), "wog-" + (process.getuid?.() ?? "local"), "demo.sqlite");
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    database = new DatabaseSync(path);
    database.exec(`pragma journal_mode=WAL; pragma busy_timeout=4000;
      create table if not exists demo_state(
        actor text not null, feature text not null, state text not null,
        primary key(actor, feature)
      );`);
  }
  database.exec("BEGIN IMMEDIATE");
  try {
    const row = database.prepare("select state from demo_state where actor=? and feature=?").get(userId, feature);
    const value = row ? JSON.parse(String(row.state)) as T : initial();
    const result = mutate(value);
    database.prepare(`insert into demo_state values(?,?,?)
      on conflict(actor,feature) do update set state=excluded.state`).run(userId, feature, JSON.stringify(value));
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function seed(id: string): DemoState {
  const personal = randomUUID();
  const team = randomUUID();
  const timezone = "Europe/Istanbul";
  const today = DateTime.now().setZone(timezone).startOf("day");
  const at = (hour: number, days = 0) => today.plus({ days, hours: hour }).toUTC().toISO();
  const now = new Date().toISOString();
  const create = (kind: Entry["kind"], title: string, fields: Partial<Entry> = {}): Entry => ({
    id: randomUUID(), kind, title, body: "", status: "active", starts_at: null, ends_at: null, due_at: null,
    timezone, url: null, project_id: null, assignee_user_id: null, data: {},
    workspace_id: personal, created_by: id, revision: 1, created_at: now, updated_at: now, ...fields,
  });
  return {
    profile: {id, name: "Uğur", timezone, preferences: {}},
    workspaces: [
      { id: personal, name: "Kişisel alan", type: "personal", role: "owner" },
      { id: team, name: "Stüdyo", type: "team", role: "owner" },
    ],
    records: [
      create("event", "Tasarım notlarını gözden geçir", { starts_at: at(10), ends_at: at(11) }),
      create("event", "Proje değerlendirmesi", { starts_at: at(14), ends_at: at(15) }),
      create("event", "Haftalık ekip buluşması", { workspace_id: team, starts_at: at(12), ends_at: at(13) }),
      create("event", "Portfolyo çalışması", { starts_at: at(18), ends_at: at(19) }),
      create("task", "Portfolyo taslağını güncelle", { status: "open", due_at: at(16), data: {priority:"high"} }),
      create("task", "Başvuru belgelerini hazırla", { status: "open", due_at: at(18, 1) }),
      create("task", "Ekip sunumunu paylaş", { workspace_id: team, status: "open", due_at: at(18, 1) }),
      create("task", "Haftalık notları düzenle", { status: "open", due_at: at(18, 2) }),
      create("note", "Yeni ürün fikirleri", { body: "İlk kullanım akışını ekip toplantısında değerlendirelim." }),
      create("capture", "shadcn/ui", { body: "Bileşenler ve erişilebilirlik notları", url: "https://ui.shadcn.com/" }),
      create("capture", "HTML web paylaşımı", { body: "PWA paylaşım hedefi için tarayıcı notları", url: "https://developer.chrome.com/docs/capabilities/web-apis/web-share-target" }),
      create("project", "Çalışma alanı araştırması", { body: "Kişisel ve ortak çalışma akışlarının tasarımı." }),
      create("application", "Yaratıcı Projeler Bursu", { status: "drafting", body: "Portfolyo ve niyet mektubu hazırlanıyor.", due_at: at(17, 9) }),
      create("application", "Tasarım Araştırmaları Programı", { status: "researching", body: "Program takvimini incele.", due_at: at(17, 16) }),
      create("opportunity", "Açık Tasarım Çağrısı", { status: "discovered", due_at: at(17, 20) }),
    ],
    invites: [],
    receipts: {},
  };
}

export function demoState<T>(actor: string, callback: (state: DemoState) => T): T {
  return withDemoFeature(actor, "workspace", () => seed(actor), callback);
}

export function demoWorkspace(state: DemoState, id: string, write = false) {
  const workspace = state.workspaces.find((item) => item.id === id);
  if (!workspace) fail(404, "Çalışma alanı bulunamadı.");
  if (write && workspace.role === "viewer") fail(403, "Bu çalışma alanında düzenleme yetkiniz yok.");
  return workspace;
}

export function validateDemoRecord(state: DemoState, workspace: string, data: RecordFields,
  existing: Entry | undefined, allowOverlap: boolean, confirmed: boolean) {
  if (data.project_id && !state.records.some(r => r.id === data.project_id && r.kind === "project" && r.workspace_id === workspace)) {
    fail(422, "Proje bu çalışma alanında bulunamadı.");
  }
  if (data.assignee_user_id && (data.kind !== "task" || data.assignee_user_id !== state.profile.id)) fail(422, "Ekip üyesi bulunamadı.");
  if (data.application_id && (data.kind !== "task" || !state.records.some(r =>
    r.id === data.application_id && r.kind === "application" && r.workspace_id === workspace))) fail(422, "Başvuru bulunamadı.");
  if (data.opportunity_id && (data.kind !== "application" || !state.records.some(r =>
    r.id === data.opportunity_id && r.kind === "opportunity" && r.workspace_id === workspace))) fail(422, "Fırsat bulunamadı.");
  if (data.kind === "application" && ["submitted","awaiting_response","interview","accepted","rejected"].includes(data.status) &&
    (!existing || !["submitted","awaiting_response","interview","accepted","rejected"].includes(existing.status)) && !confirmed) {
    fail(409, "Başvuru gönderimini doğrulayın.", "needs_confirmation");
  }
  if (data.kind !== "event") return;
  if (!data.starts_at || !data.ends_at || Date.parse(data.ends_at) <= Date.parse(data.starts_at)) {
    fail(422, "Etkinlik için geçerli bir başlangıç ve bitiş saati seçin.");
  }

  const start = Date.parse(data.starts_at);
  const end = Date.parse(data.ends_at);
  const overlap = state.records.filter(r => r.kind === "event" && r.id !== existing?.id &&
    state.workspaces.some(w => w.id === r.workspace_id) && r.starts_at && r.ends_at &&
    Date.parse(r.starts_at) < end && Date.parse(r.ends_at) > start);
  const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
  const same = overlap.find(r => r.workspace_id === workspace && Date.parse(r.starts_at!) === start && Date.parse(r.ends_at!) === end &&
    r.project_id === data.project_id && normalize(r.title) === normalize(data.title));
  if (same) fail(409, "Bu etkinlik zaten var.", "duplicate", { id: same.id });
  if (overlap.length && !allowOverlap && (!existing || existing.starts_at !== data.starts_at || existing.ends_at !== data.ends_at)) fail(409, "Bu saatte takvimde başka bir etkinlik var.", "conflict");
}
