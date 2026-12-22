import { DateTime } from "luxon";
import { z } from "zod";
import type { Workspace } from "./model";
import { uuid } from "./model";

export const actionSchema = z.object({
  request_id: uuid,
  kind: z.enum(["event","task","note"]),
  title: z.string().trim().min(1).max(180),
  workspace_id: uuid.nullable(),
  starts_at: z.iso.datetime({offset:true}).nullable(),
  ends_at: z.iso.datetime({offset:true}).nullable(),
  due_at: z.iso.datetime({offset:true}).nullable(),
  assignee_user_id: uuid.nullable().optional(),
  allow_overlap: z.boolean().optional(),
}).strict();
export type ProposedAction = z.infer<typeof actionSchema> & { problems?: string[] };

function normalized(text: string) {
  return text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{Diacritic}/gu,"").replaceAll("ı","i");
}

function dateAndTime(text: string, zone: string, now: Date) {
  const value = normalized(text);
  const today = DateTime.fromJSDate(now,{zone}).startOf("day");
  const explicit = value.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  let date = explicit ? DateTime.fromISO(explicit[1],{zone}) : null;
  if (!date && /\b(ertesi gun|yarin|tomorrow)\b/.test(value)) date = today.plus({days:1});
  if (!date && /\b(bugun|today)\b/.test(value)) date = today;
  const time = value.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/) ??
    value.match(/(?:\bsaat\s+|\bat\s+)([01]?\d|2[0-3])\b/) ??
    value.match(/\b([01]?\d|2[0-3])\s*['’]\s*(?:te|ta|de|da)\b/);
  if (!date?.isValid || !time) return null;
  return date.set({ hour:Number(time[1]), minute:Number(time[2] ?? "0") });
}

export function planActions(input: string, workspaces: Workspace[], zone: string, now = new Date()): ProposedAction[] {
  const personal = workspaces.find(workspace => workspace.type === "personal");
  const teams = workspaces.filter(workspace => workspace.type === "team");
  const clauses = input.split(/\r?\n|\s*;\s*|\s+ve\s+|\s+and\s+/i).map(s => s.trim()).filter(Boolean).slice(0,10);
  return clauses.flatMap(clause => {
    const text = normalized(clause);
    const kind = /\b(toplanti(?:si|ya|yi|lar)?|meeting|event|etkinlik|takvime)\b/.test(text) ? "event" :
      /\b(not|note|notu|notunu)\b/.test(text) ? "note" :
      /\b(gorev|task|todo|yapsin|tamamla\w*|hazirla\w*|hatirlat)\b/.test(text) ? "task" : null;
    if (!kind) return [];

    const names = new Set(text.split(/[^\p{L}\p{N}]+/u));
    const named = teams.filter(team => {
      const words = normalized(team.name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      return words.length === 1 ? names.has(words[0]) : (" " + text + " ").includes(" " + words.join(" ") + " ");
    });
    const privateRequest = /\b(kendim icin|kisisel|personal|myself)\b/.test(text);
    const teamRequest = /\b(ekip|ekibi|ekibine|ekiple|team)\b/.test(text);
    const ambiguousScope = named.length > 1 || (!privateRequest && teamRequest && named.length !== 1) ||
      (privateRequest && (teamRequest || named.length > 0)) || /\byapsin\b/.test(text) && named.length !== 1;
    const scope = ambiguousScope ? null : named[0] ?? personal;
    const problems: string[] = [];
    if (!scope) problems.push("Hedef alanı seç.");
    if (scope?.role === "viewer") problems.push("Bu alanda yalnızca okuma yetkin var.");
    if (kind === "task" && /\byapsin\b/.test(text)) problems.push("Atanacak ekip üyesini seç.");
    const start = dateAndTime(clause, zone, now);
    const minutes = text.match(/\b(\d{1,3})\s*(?:dakika|minutes?)\b/);
    const proposedDuration = minutes ? Number(minutes[1]) : 0;
    if (kind === "event" && !start) problems.push("Tarih ve başlangıç saatini seç.");
    if (kind === "event" && (!proposedDuration || proposedDuration > 480)) problems.push("Bitiş saatini seç.");
    const title = clause.replace(/^(?:not|görev|etkinlik|note|task|event)\s*:\s*/i,"")
      .replace(/\s+(?:not al|not et|göreve ekle|takvime ekle)\s*[.!]?$/i,"").trim().slice(0,180) || clause.slice(0,180);
    return [{
      request_id: crypto.randomUUID(), kind, title, workspace_id: scope?.id ?? null,
      starts_at: kind === "event" ? start?.toUTC().toISO() ?? null : null,
      ends_at: kind === "event" && start && proposedDuration > 0 && proposedDuration <= 480
        ? start.plus({minutes:proposedDuration}).toUTC().toISO() : null,
      due_at: kind === "task" ? start?.toUTC().toISO() ?? null : null,
      problems,
    }];
  });
}
