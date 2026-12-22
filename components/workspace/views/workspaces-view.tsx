"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  MailPlus,
  Plus,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import {
  WorkspaceApiError,
  fetchWorkspaceMembers,
  mutateWorkspace,
} from "../api-client";
import { formatShortDate } from "../date-utils";
import {
  ROLE_LABELS,
  buildScopedHref,
  canManageMembers,
  type Role,
  type WorkspaceInfo,
  type WorkspaceInvite,
  type WorkspaceMember,
  type WorkspaceUser,
} from "../types";
import { ConfirmModal, ScopeBadge, StatusBadge } from "../ui-primitives";

export function WorkspacesView({
  user,
  workspaces,
  activeWorkspace,
  focusedTeamId,
  demo,
  timezone,
  railToggleSlot,
  onSelectWorkspace,
  onRefreshWorkspaces,
  onWorkspaceLeft,
  onNotify,
}: {
  user: WorkspaceUser;
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo;
  focusedTeamId?: string | null;
  demo: boolean;
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onSelectWorkspace: (workspaceId: string) => void;
  onRefreshWorkspaces: () => Promise<WorkspaceInfo[]>;
  onWorkspaceLeft: (leftWorkspaceId: string) => void;
  onNotify: (text: string, tone?: "positive" | "attention" | "danger" | "info") => void;
}) {
  const defaultInspectId = useMemo(() => {
    if (focusedTeamId && workspaces.some((w) => w.id === focusedTeamId)) {
      return focusedTeamId;
    }
    if (activeWorkspace.type === "team") return activeWorkspace.id;
    return workspaces.find((w) => w.type === "team")?.id ?? activeWorkspace.id;
  }, [focusedTeamId, workspaces, activeWorkspace]);

  const [userPickedId, setUserPickedId] = useState<string | null>(null);

  const managedWorkspace = useMemo(() => {
    if (userPickedId) {
      const picked = workspaces.find((w) => w.id === userPickedId);
      if (picked) return picked;
    }
    return workspaces.find((w) => w.id === defaultInspectId) ?? activeWorkspace;
  }, [workspaces, userPickedId, defaultInspectId, activeWorkspace]);

  // Create & Accept Forms
  const [newTeamName, setNewTeamName] = useState("");
  const [acceptToken, setAcceptToken] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Members & Invites State for Managed Workspace
  const [directoryByWorkspace, setDirectoryByWorkspace] = useState<
    Record<string, { members: WorkspaceMember[]; invites: WorkspaceInvite[] }>
  >({});
  const [memberError, setMemberError] = useState("");

  // Invite Form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member" | "viewer">("member");
  const [generatedInvite, setGeneratedInvite] = useState<{
    workspaceId: string;
    token: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Confirmations
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<WorkspaceMember | null>(null);

  const currentDirectory = directoryByWorkspace[managedWorkspace.id];
  const members = currentDirectory?.members ?? [];
  const invites = currentDirectory?.invites ?? [];
  const loadingMembers = currentDirectory === undefined && !memberError;
  const generatedToken =
    generatedInvite?.workspaceId === managedWorkspace.id ? generatedInvite.token : "";

  async function loadManagedMembers(targetId: string, signal?: AbortSignal) {
    setMemberError("");
    try {
      const res = await fetchWorkspaceMembers(targetId, signal);
      if (!signal?.aborted) {
        setDirectoryByWorkspace((prev) => ({
          ...prev,
          [targetId]: { members: res.members, invites: res.invites },
        }));
      }
    } catch (err) {
      if (!signal?.aborted) {
        setMemberError(
          err instanceof WorkspaceApiError ? err.message : "Üye listesi alınamadı."
        );
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkspaceMembers(managedWorkspace.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDirectoryByWorkspace((prev) => ({
            ...prev,
            [managedWorkspace.id]: { members: res.members, invites: res.invites },
          }));
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setMemberError(
            err instanceof WorkspaceApiError ? err.message : "Üye listesi alınamadı."
          );
        }
      });
    return () => controller.abort();
  }, [managedWorkspace.id]);

  async function handleCreateTeam(event: React.FormEvent) {
    event.preventDefault();
    const clean = newTeamName.trim();
    if (clean.length < 2 || formBusy) return;
    setFormBusy(true);
    setFormError("");
    try {
      const res = await mutateWorkspace({ action: "create", name: clean });
      const createdId =
        typeof res.workspace_id === "string"
          ? res.workspace_id
          : typeof res.id === "string"
            ? res.id
            : null;
      setNewTeamName("");
      const updatedList = await onRefreshWorkspaces();
      if (createdId && updatedList.some((w) => w.id === createdId)) {
        setUserPickedId(createdId);
        onSelectWorkspace(createdId);
      }
      onNotify(`"${clean}" ekip çalışma alanı oluşturuldu.`, "positive");
    } catch (err) {
      setFormError(
        err instanceof WorkspaceApiError ? err.message : "Ekip alanı oluşturulamadı."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function handleAcceptInvite(event: React.FormEvent) {
    event.preventDefault();
    const clean = acceptToken.trim();
    if (clean.length < 22 || formBusy) return;
    setFormBusy(true);
    setFormError("");
    try {
      const res = await mutateWorkspace({ action: "accept", token: clean });
      const joinedId =
        typeof res.workspace_id === "string"
          ? res.workspace_id
          : typeof res.id === "string"
            ? res.id
            : null;
      setAcceptToken("");
      const updatedList = await onRefreshWorkspaces();
      if (joinedId && updatedList.some((w) => w.id === joinedId)) {
        setUserPickedId(joinedId);
        onSelectWorkspace(joinedId);
      }
      onNotify("Ekip daveti kabul edildi.", "positive");
    } catch (err) {
      setFormError(
        err instanceof WorkspaceApiError ? err.message : "Davet kodu doğrulanamadı."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function handleSendInvite(event: React.FormEvent) {
    event.preventDefault();
    const cleanEmail = inviteEmail.trim();
    if (!cleanEmail || formBusy) return;
    setFormBusy(true);
    setMemberError("");
    setGeneratedInvite(null);
    try {
      const res = await mutateWorkspace({
        action: "invite",
        workspace_id: managedWorkspace.id,
        email: cleanEmail,
        role: inviteRole,
      });
      const token = typeof res.token === "string" ? res.token : "";
      if (token) {
        setGeneratedInvite({ workspaceId: managedWorkspace.id, token });
      }
      setInviteEmail("");
      await loadManagedMembers(managedWorkspace.id);
      onNotify("Tek kullanımlık ekip daveti oluşturuldu.", "positive");
    } catch (err) {
      setMemberError(
        err instanceof WorkspaceApiError ? err.message : "Davet oluşturulamadı."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    setFormBusy(true);
    setMemberError("");
    try {
      await mutateWorkspace({
        action: "revoke_invite",
        workspace_id: managedWorkspace.id,
        invite_id: inviteId,
      });
      await loadManagedMembers(managedWorkspace.id);
      onNotify("Davet iptal edildi.", "info");
    } catch (err) {
      setMemberError(
        err instanceof WorkspaceApiError ? err.message : "Davet iptal edilemedi."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function handleRoleUpdate(memberUserId: string, nextRole: Role) {
    setFormBusy(true);
    setMemberError("");
    try {
      await mutateWorkspace({
        action: "role",
        workspace_id: managedWorkspace.id,
        user_id: memberUserId,
        role: nextRole,
      });
      await loadManagedMembers(managedWorkspace.id);
      await onRefreshWorkspaces();
      onNotify("Üye rolü güncellendi.", "positive");
    } catch (err) {
      setMemberError(
        err instanceof WorkspaceApiError ? err.message : "Rol güncellenemedi."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function confirmRevokeMember() {
    if (!revokeTarget) return;
    setFormBusy(true);
    setMemberError("");
    try {
      await mutateWorkspace({
        action: "revoke",
        workspace_id: managedWorkspace.id,
        user_id: revokeTarget.user_id,
      });
      setRevokeTarget(null);
      await loadManagedMembers(managedWorkspace.id);
      onNotify("Üyenin çalışma alanı erişimi kaldırıldı.", "info");
    } catch (err) {
      setMemberError(
        err instanceof WorkspaceApiError ? err.message : "Üye çıkarılamadı."
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function confirmLeaveWorkspace() {
    if (managedWorkspace.type !== "team") return;
    const leavingId = managedWorkspace.id;
    setFormBusy(true);
    setMemberError("");
    try {
      await mutateWorkspace({
        action: "leave",
        workspace_id: leavingId,
      });
      setConfirmLeaveOpen(false);
      onWorkspaceLeft(leavingId);
      await onRefreshWorkspaces();
      onNotify("Ekip çalışma alanından ayrıldınız. Kişisel verileriniz korundu.", "info");
    } catch (err) {
      setMemberError(
        err instanceof WorkspaceApiError ? err.message : "Ekipten ayrılma tamamlanamadı."
      );
    } finally {
      setFormBusy(false);
    }
  }

  const canInviteOrRevoke = canManageMembers(managedWorkspace);
  const isOwner = managedWorkspace.type === "team" && managedWorkspace.role === "owner";

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Çalışma Alanları ve Ekipler</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              Kişisel alanınız tamamen özeldir; ekip alanları yalnızca aktif üyelerle paylaşılır
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">{railToggleSlot}</div>
      </header>

      {/* Privacy & Isolation Guarantee Banner */}
      <section className="glass-panel p-4 flex items-start gap-3">
        <ShieldCheck size={19} className="mt-0.5 shrink-0" style={{ color: "var(--action)" }} aria-hidden="true" />
        <div className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
          <strong className="text-sm block mb-0.5" style={{ color: "var(--ink)" }}>
            Veri İzolasyonu Sözleşmesi
          </strong>
          Kişisel hafızanız, sohbet arşiviniz, özel takviminiz ve BYOK API anahtarlarınız ekip
          yöneticileri dahil hiçbir ekip üyesine açılmaz. Yalnızca açıkça bir ekip alanında
          oluşturduğunuz veya kopyaladığınız ortak kayıtlar ilgili ekip üyelerine görünür.
        </div>
      </section>

      {/* Top Row: Workspaces Directory + Create / Accept Team */}
      <div className="wog-bento-grid wog-bento-grid-2">
        {/* Workspaces List */}
        <section className="glass-panel wog-section-card" aria-label="Üyesi olduğunuz alanlar">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <Users size={18} style={{ color: "var(--action)" }} />
              <span>Alanlarım ({workspaces.length})</span>
            </h2>
          </div>

          <div className="ws-list">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace.id;
              const isManaged = ws.id === managedWorkspace.id;
              return (
                <div
                  key={ws.id}
                  className={`glass-card p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    isManaged ? "surface-tint-team" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0" style={{ color: "var(--action)" }} aria-hidden="true">
                      {ws.type === "personal" ? <Lock size={16} /> : <Users size={16} />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm font-bold truncate">{ws.name}</strong>
                        <StatusBadge
                          label={ws.type === "personal" ? "Özel" : ROLE_LABELS[ws.role]}
                          tone={ws.type === "personal" ? "neutral" : "info"}
                          icon={null}
                        />
                        {isActive && (
                          <StatusBadge label="Aktif kapsam" tone="positive" icon={null} />
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                        {ws.type === "personal"
                          ? "Tek üyeli değiştirilemez kişisel çalışma alanı"
                          : "Ortak takvim, görev, proje ve başvuru alanı"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isActive && (
                      <button
                        type="button"
                        className="glass-btn glass-btn-primary glass-btn-sm"
                        onClick={() => onSelectWorkspace(ws.id)}
                      >
                        Bu alana geç
                      </button>
                    )}
                    {ws.type === "team" && (
                      <Link
                        href={buildScopedHref(`/workspaces/${ws.id}/members`, ws.id)}
                        className="glass-btn glass-btn-sm"
                        onClick={() => setUserPickedId(ws.id)}
                      >
                        Üyeler
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Create Team & Accept Invite Forms */}
        <section className="glass-panel wog-section-card" aria-label="Yeni ekip ve davet kabul">
          <form onSubmit={handleCreateTeam} className="wog-form">
            <h2 className="wog-section-title">
              <Plus size={18} style={{ color: "var(--action)" }} />
              <span>Yeni ekip alanı oluştur</span>
            </h2>
            <label className="glass-field">
              <span>Ekip adı</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  className="glass-input"
                  minLength={2}
                  maxLength={60}
                  required
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="Örn: Centerp, Stellae, Araştırma Ekibi"
                />
                <button
                  type="submit"
                  className="glass-btn glass-btn-primary shrink-0"
                  disabled={formBusy || newTeamName.trim().length < 2}
                >
                  Oluştur
                </button>
              </div>
            </label>
          </form>

          <div style={{ borderTop: "1px solid var(--divider)" }} className="pt-3">
            <form onSubmit={handleAcceptInvite} className="wog-form">
              <h2 className="wog-section-title">
                <KeyRound size={18} style={{ color: "var(--action)" }} />
                <span>Davet kodu ile ekibe katıl</span>
              </h2>
              <label className="glass-field">
                <span>Tek kullanımlık davet anahtarı</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="glass-input font-mono text-xs"
                    minLength={22}
                    maxLength={160}
                    required
                    value={acceptToken}
                    onChange={(e) => setAcceptToken(e.target.value)}
                    placeholder="Paylaşılan davet anahtarını yapıştırın…"
                  />
                  <button
                    type="submit"
                    className="glass-btn shrink-0"
                    disabled={formBusy || acceptToken.trim().length < 22}
                  >
                    Katıl
                  </button>
                </div>
              </label>
            </form>
          </div>

          {formError && (
            <div className="wog-callout surface-tint-danger" role="alert">
              {formError}
            </div>
          )}
        </section>
      </div>

      {/* Member & Invite Management Section for Selected Workspace */}
      <section className="glass-panel wog-section-card" aria-label="Üye ve davet yönetimi">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="wog-section-title">
              <Users size={18} style={{ color: "var(--action)" }} />
              <span>{managedWorkspace.name} — Üyeler ve İzinler</span>
            </h2>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              {managedWorkspace.type === "personal"
                ? "Kişisel çalışma alanına başka üye eklenemez."
                : `Bu ekipteki rolünüz: ${ROLE_LABELS[managedWorkspace.role]}. Üyelerin özel sohbetleri ve kişisel hafızası gizlidir.`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {workspaces.filter((w) => w.type === "team").length > 1 && (
              <select
                className="glass-select text-xs"
                style={{ width: "auto", minHeight: 34 }}
                value={managedWorkspace.id}
                onChange={(e) => {
                  setMemberError("");
                  setUserPickedId(e.target.value);
                }}
                aria-label="Yönetilecek ekip seç"
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}

            {managedWorkspace.type === "team" && managedWorkspace.role !== "owner" && (
              <button
                type="button"
                className="glass-btn glass-btn-danger glass-btn-sm"
                disabled={formBusy}
                onClick={() => setConfirmLeaveOpen(true)}
              >
                <LogOut size={14} /> Ekipten ayrıl
              </button>
            )}
          </div>
        </div>

        {/* Invite Member Form (Owner & Admin on Team Workspace) */}
        {canInviteOrRevoke && (
          <div className="glass-card p-4 flex flex-col gap-3">
            <form
              onSubmit={handleSendInvite}
              className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_auto] gap-2.5 items-end"
            >
              <label className="glass-field">
                <span>Davet edilecek doğrulanmış e-posta</span>
                <input
                  type="email"
                  className="glass-input text-sm"
                  required
                  maxLength={254}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="uye@ornek.com"
                />
              </label>
              <label className="glass-field">
                <span>Yetki rolü</span>
                <select
                  className="glass-select text-sm"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as "admin" | "member" | "viewer")
                  }
                >
                  {isOwner && <option value="admin">Yönetici (Admin)</option>}
                  <option value="member">Üye (Oluştur / Düzenle)</option>
                  <option value="viewer">İzleyici (Salt okunur)</option>
                </select>
              </label>
              <button
                type="submit"
                className="glass-btn glass-btn-primary"
                disabled={formBusy || !inviteEmail.trim()}
              >
                <MailPlus size={15} /> Davet oluştur
              </button>
            </form>

            {demo && (
              <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
                Not: Yerel demo modunda yeni ekip oluşturma aktiftir; çok kullanıcılı e-posta davet
                ve üye iptali gerçek Supabase oturumunda çalışır.
              </p>
            )}

            {generatedToken && (
              <div className="wog-callout surface-tint-positive flex flex-col gap-2" role="status">
                <strong className="text-xs">
                  Tek kullanımlık davet anahtarı oluşturuldu (yalnızca bir kez gösterilir):
                </strong>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 p-2 rounded-lg text-xs break-all" style={{ background: "var(--glass-elevated)" }}>
                    {generatedToken}
                  </code>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(generatedToken);
                      setCopiedToken(true);
                      setTimeout(() => setCopiedToken(false), 2000);
                    }}
                  >
                    {copiedToken ? <Check size={13} /> : <Copy size={13} />}
                    {copiedToken ? "Kopyalandı" : "Kopyala"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {memberError && (
          <div className="wog-callout surface-tint-danger" role="alert">
            {memberError}
          </div>
        )}

        {/* Active Members Table */}
        {loadingMembers ? (
          <div className="wog-skeleton h-24 w-full" />
        ) : (
          <div className="wog-table-wrap">
            <table className="wog-table">
              <thead>
                <tr>
                  <th>Üye</th>
                  <th>Rol</th>
                  <th>Durum</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const isSelf = member.user_id === user.id;
                  return (
                    <tr key={member.user_id}>
                      <td className="font-semibold">
                        {member.display_name}
                        {isSelf && (
                          <span className="text-xs font-normal ml-1.5" style={{ color: "var(--muted)" }}>
                            (Siz)
                          </span>
                        )}
                      </td>
                      <td>
                        {isOwner && !isSelf && managedWorkspace.type === "team" ? (
                          <select
                            className="glass-select text-xs"
                            style={{ width: "auto", minHeight: 32, padding: "4px 8px" }}
                            value={member.role}
                            disabled={formBusy}
                            aria-label={`${member.display_name} rolü`}
                            onChange={(e) =>
                              void handleRoleUpdate(member.user_id, e.target.value as Role)
                            }
                          >
                            <option value="admin">Yönetici</option>
                            <option value="member">Üye</option>
                            <option value="viewer">İzleyici</option>
                            <option value="owner">Kurucu devri</option>
                          </select>
                        ) : (
                          <StatusBadge
                            label={ROLE_LABELS[member.role] ?? member.role}
                            tone={member.role === "owner" ? "positive" : "info"}
                            icon={null}
                          />
                        )}
                      </td>
                      <td>
                        <StatusBadge
                          label={member.state === "active" ? "Aktif" : member.state}
                          tone="positive"
                          icon={null}
                        />
                      </td>
                      <td className="text-right">
                        {canInviteOrRevoke && !isSelf && member.role !== "owner" && (
                          <button
                            type="button"
                            className="glass-btn glass-btn-danger glass-btn-sm"
                            disabled={formBusy}
                            onClick={() => setRevokeTarget(member)}
                          >
                            <UserMinus size={13} /> Erişimi kaldır
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Invites List */}
        {invites.length > 0 && (
          <div className="flex flex-col gap-2 pt-2">
            <h3 className="m-0 text-sm font-bold">Gönderilen Davetler</h3>
            <div className="ws-list">
              {invites.map((inv) => {
                const isPending = !inv.accepted_at && !inv.revoked_at;
                return (
                  <div key={inv.id} className="glass-card ws-item-row">
                    <div>
                      <div className="ws-item-title">{inv.normalized_email}</div>
                      <div className="ws-item-meta">
                        <span>Rol: {ROLE_LABELS[inv.role]}</span>
                        <span>• Bitiş: {formatShortDate(inv.expires_at, timezone)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={
                          inv.revoked_at
                            ? "İptal edildi"
                            : inv.accepted_at
                              ? "Kabul edildi"
                              : "Bekliyor"
                        }
                        tone={
                          inv.revoked_at
                            ? "danger"
                            : inv.accepted_at
                              ? "positive"
                              : "attention"
                        }
                        icon={null}
                      />
                      {canInviteOrRevoke && isPending && (
                        <button
                          type="button"
                          className="glass-btn glass-btn-danger glass-btn-sm"
                          disabled={formBusy}
                          onClick={() => void handleRevokeInvite(inv.id)}
                        >
                          <Trash2 size={13} /> İptal et
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Confirm Leave Team Dialog */}
      <ConfirmModal
        open={confirmLeaveOpen}
        title={`${managedWorkspace.name} ekibinden ayrıl`}
        description="Bu ekip çalışma alanından ayrıldığınızda ortak ekip takvimi ve kayıtlarına erişiminiz anında sonlanır. Kişisel alanınız, hafızanız ve özel notlarınız olduğu gibi korunur."
        confirmLabel="Ekipten ayrıl"
        danger
        busy={formBusy}
        onCancel={() => setConfirmLeaveOpen(false)}
        onConfirm={() => void confirmLeaveWorkspace()}
      />

      {/* Confirm Revoke Member Dialog */}
      <ConfirmModal
        open={revokeTarget !== null}
        title="Üye erişimini kaldır"
        description={
          revokeTarget
            ? `${revokeTarget.display_name} kullanıcısının ${managedWorkspace.name} çalışma alanındaki erişimi hemen sonlandırılacak.`
            : ""
        }
        confirmLabel="Erişimi kaldır"
        danger
        busy={formBusy}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void confirmRevokeMember()}
      />
    </div>
  );
}
