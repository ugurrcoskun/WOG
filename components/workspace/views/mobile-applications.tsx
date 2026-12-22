"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAppearance } from "@/components/extra/theme";
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileText,
  FolderClosed,
  MessageCircle,
  Mic,
  Plus,
} from "lucide-react";
import { Button } from "@/components/glass/button";
import { Card } from "@/components/glass/card";
import { SegmentedControl, SegmentedControlItem } from "@/components/glass/segmented-control";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";
import { LiquidGlassOrb } from "@/components/ui/liquid-glass-orb";
import {
  buildScopedHref,
  getEntryStatusDisplay,
  readStringData,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { ApplicationAnswers, type UpdateApplication } from "./application-answers";

const closedStatuses = new Set(["accepted", "rejected", "withdrawn", "archived"]);
const filters = [
  { key: "all", label: "Tümü" },
  { key: "active", label: "Aktif" },
  { key: "archive", label: "Arşiv" },
] as const;
type Filter = (typeof filters)[number]["key"];
type Props = {
  scope: WorkspaceInfo;
  applications: WorkspaceEntry[];
  projects: Map<string, string>;
  tasks: WorkspaceEntry[];
  selected: string | null;
  canWrite: boolean;
  onSelect: (id: string | null) => void;
  onCreate: () => void;
  onEdit: (record: WorkspaceEntry) => void;
  onShare: (record: WorkspaceEntry) => void;
  onDelete: (record: WorkspaceEntry) => void;
  onUpdate: UpdateApplication;
  onToggleTask: (record: WorkspaceEntry) => Promise<void>;
  onAddTask: (record: WorkspaceEntry, title: string) => Promise<boolean>;
};

export function ApplicationStatus({ record }: { record: WorkspaceEntry }) {
  const { label, tone } = getEntryStatusDisplay(record);

  return (
    <span className="wog-application-status" data-tone={tone}>
      {record.status === "drafting" ? "Taslak" : label}
    </span>
  );
}

function TaskRow({
  task,
  canWrite,
  onToggle,
}: {
  task: WorkspaceEntry;
  canWrite: boolean;
  onToggle: Props["onToggleTask"];
}) {
  return (
    <label className="wog-mobile-task">
      <input
        className="wog-checkbox"
        type="checkbox"
        checked={task.status === "done"}
        disabled={!canWrite}
        onChange={() => void onToggle(task)}
      />
      <span>{task.title}</span>
    </label>
  );
}

function MobileDetail({
  record,
  tasks,
  canWrite,
  onSelect,
  onEdit,
  onShare,
  onDelete,
  onUpdate,
  onToggleTask,
  onAddTask,
  scope,
}: Omit<Props, "applications" | "projects" | "selected" | "onCreate"> & { record: WorkspaceEntry }) {
  const [taskTitle, setTaskTitle] = useState("");
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [saving, setSaving] = useState(false);
  const { resolvedMode, toggle } = useAppearance();
  const router = useRouter();
  const source = readStringData(record.data, "source_platform");
  const documentsHref = buildScopedHref("/documents", record.workspace_id, { record: record.id, from: "applications" });

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskTitle.trim() || saving) return;
    setSaving(true);
    try {
      if (await onAddTask(record, taskTitle.trim())) {
        setTaskTitle("");
        setShowTaskForm(false);
      }
    } finally {
      setSaving(false);
    }
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (prompt.trim()) router.push(buildScopedHref("/assistant", scope.id, { prompt: prompt.trim() }));
  }

  return (
    <section className="wog-mobile-application-detail">
      <div className="wog-mobile-detail-bar">
        <Button type="button" variant="glass" size="icon" className="wog-liquid-circle"
          onClick={() => onSelect(null)} aria-label="Başvurulara dön">
          <ChevronLeft className="size-5" />
        </Button>
        <details className="wog-mobile-detail-menu">
          <summary className="wog-liquid-circle" aria-label="Başvuru seçenekleri">
            <Ellipsis size={23} />
          </summary>
          <div className="glass-elevated">
            <Button variant="ghost" onClick={toggle}>{resolvedMode === "dark" ? "Gündüze geç" : "Geceye geç"}</Button>
            {canWrite && <Button variant="ghost" onClick={() => onEdit(record)}>Düzenle</Button>}
            <Button variant="ghost" onClick={() => onShare(record)}>Başka alana kopyala</Button>
            {canWrite && <Button variant="destructive" onClick={() => onDelete(record)}>Sil</Button>}
          </div>
        </details>
      </div>
      <header className="wog-mobile-detail-heading">
        <h1>{record.title}</h1>
        <ApplicationStatus record={record} />
      </header>

      <div className="wog-mobile-detail-stack">
        <Card asChild size="sm" elevation="flat" className="wog-mobile-detail-card">
          <details>
            <summary><FileText size={21} /><strong>Form cevapları</strong><ChevronRight size={17} /></summary>
            <div className="wog-mobile-detail-content">
              <ApplicationAnswers app={record} canWrite={canWrite} onUpdate={onUpdate} />
            </div>
          </details>
        </Card>
        <Card asChild size="sm" elevation="flat" className="wog-mobile-detail-card wog-mobile-detail-link">
          <Link href={documentsHref}>
            <FolderClosed size={21} /><strong>Belgeler</strong><ChevronRight size={17} />
          </Link>
        </Card>
        <Card asChild size="sm" elevation="flat" className="wog-mobile-detail-card">
          <details>
            <summary>
              <MessageCircle size={21} />
              <span><strong>Kaynak</strong>{source && <small>{source}</small>}</span>
              <ChevronRight size={17} />
            </summary>
            <div className="wog-mobile-detail-content">
              {record.body && <p>{record.body}</p>}
              {record.url && <a href={record.url} target="_blank" rel="noreferrer">Başvuru kaynağını aç</a>}
              {scope.type === "personal" && <Link href="/archive">Sohbet arşivini aç</Link>}
              {!record.body && !record.url && scope.type !== "personal" && <p>Kaynak eklenmedi.</p>}
            </div>
          </details>
        </Card>
      </div>

      {(tasks.length > 0 || canWrite) && (
        <Card asChild size="sm" elevation="flat" className="wog-mobile-followups">
          <section aria-label="Takip görevleri">
            <div className="wog-mobile-followup-head">
              <h2>Takip görevi</h2>
              {canWrite && (
                <Button type="button" variant="ghost" size="icon" onClick={() => setShowTaskForm(open => !open)}
                  aria-label="Takip görevi ekle" aria-expanded={showTaskForm}>
                  <Plus className="size-5" />
                </Button>
              )}
            </div>
            {tasks.map(task => <TaskRow key={task.id} task={task} canWrite={canWrite} onToggle={onToggleTask} />)}
            {canWrite && showTaskForm && (
              <form onSubmit={addTask} className="wog-mobile-task-input">
                <input className="glass-input" aria-label="Takip görevi başlığı" placeholder="Görev başlığı"
                  value={taskTitle} maxLength={180} onChange={event => setTaskTitle(event.target.value)} />
                <Button type="submit" variant="glass" size="icon" disabled={saving || !taskTitle.trim()}
                  aria-label="Takip görevini kaydet">
                  <ArrowUp className="size-5" />
                </Button>
              </form>
            )}
          </section>
        </Card>
      )}
      <WogLiquidLens
        tone="capsule"
        borderRadius="999px"
        refraction={1.35}
        bevel={0.26}
        frost={3}
        edgeHighlight={0.98}
        className="wog-mobile-agent-lens"
      >
        <form onSubmit={ask} className="wog-mobile-agent-pill">
          <input aria-label="Asistana sor" placeholder="Asistana sor…" value={prompt}
            onChange={event => setPrompt(event.target.value)} />
          {prompt.trim() ? (
            <button type="submit" aria-label="Mesajı asistana aç"><ArrowUp size={20} /></button>
          ) : (
            <Link href={buildScopedHref("/voice", scope.id)} aria-label="Sesli kayıt" className="wog-mobile-agent-orb">
              <LiquidGlassOrb size="sm"><Mic size={19} strokeWidth={1.9} /></LiquidGlassOrb>
            </Link>
          )}
        </form>
      </WogLiquidLens>
    </section>
  );
}

export default function MobileApplications(props: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const active = props.applications.find(item => item.id === props.selected);
  const visible = props.applications.filter(item => filter === "all" ||
    (filter === "archive" ? closedStatuses.has(item.status) : !closedStatuses.has(item.status)));
  const tasks = props.tasks.filter(task => task.status !== "done");

  return (
    <div className="wog-mobile-applications">
      {active ? (
        <MobileDetail key={active.id} {...props} record={active}
          tasks={props.tasks.filter(task =>
            (task.application_id ?? readStringData(task.data, "application_id")) === active.id)} />
      ) : (
        <section className="wog-mobile-application-list">
          <header className="wog-mobile-application-heading">
            <h1>Başvurular</h1>
            {props.canWrite && (
              <Button type="button" variant="glass" size="icon" className="wog-liquid-circle"
                onClick={props.onCreate} aria-label="Başvuru ekle">
                <Plus className="size-7" />
              </Button>
            )}
          </header>
          <SegmentedControl className="wog-mobile-app-filters glass-liquid" aria-label="Başvuru filtresi" value={filter}
            onValueChange={value => { if (filters.some(item => item.key === value)) setFilter(value as Filter); }}>
            {filters.map(item => <SegmentedControlItem key={item.key} value={item.key}>{item.label}</SegmentedControlItem>)}
          </SegmentedControl>
          <ul className="wog-mobile-app-rows">
            {visible.map(record => {
              const project = record.project_id ? props.projects.get(record.project_id) : null;
              return (
                <li key={record.id}>
                  <Card asChild size="sm" elevation="flat" className="wog-mobile-app-row">
                    <button type="button" onClick={() => props.onSelect(record.id)}>
                      <span><strong>{record.title}</strong>{project && <small>{project}</small>}</span>
                      <ApplicationStatus record={record} />
                      <ChevronRight size={17} />
                    </button>
                  </Card>
                </li>
              );
            })}
          </ul>
          {!visible.length && <p className="wog-mobile-empty">Bu filtrede başvuru yok.</p>}
          {tasks.length > 0 && (
            <section className="wog-mobile-list-followups">
              <h2>Takip görevleri</h2>
              {tasks.map(task => <TaskRow key={task.id} task={task} canWrite={props.canWrite} onToggle={props.onToggleTask} />)}
            </section>
          )}
        </section>
      )}
    </div>
  );
}
