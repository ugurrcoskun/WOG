"use client";

import React from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/glass/dialog";
import { Button } from "@/components/glass/button";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Lock,
  Users,
  X,
} from "lucide-react";
import { ROLE_LABELS, type StatusTone, type ToastMessage, type WorkspaceInfo } from "./types";

export function StatusBadge({
  label,
  tone = "neutral",
  icon,
}: {
  label: string;
  tone?: StatusTone;
  icon?: React.ReactNode;
}) {
  const toneClass =
    tone === "info"
      ? "status-info"
      : tone === "positive"
        ? "status-positive"
        : tone === "attention"
          ? "status-attention"
          : tone === "danger"
            ? "status-danger"
            : "";

  const defaultIcon =
    icon !== undefined ? (
      icon
    ) : tone === "positive" ? (
      <CheckCircle2 size={12} aria-hidden="true" />
    ) : tone === "attention" ? (
      <AlertTriangle size={12} aria-hidden="true" />
    ) : tone === "danger" ? (
      <AlertCircle size={12} aria-hidden="true" />
    ) : tone === "info" ? (
      <Info size={12} aria-hidden="true" />
    ) : null;

  return (
    <span className={`status-pill ${toneClass}`}>
      {defaultIcon}
      <span>{label}</span>
    </span>
  );
}

export function ScopeBadge({
  workspace,
  showRole = false,
}: {
  workspace: WorkspaceInfo | undefined | null;
  showRole?: boolean;
}) {
  if (!workspace) return null;
  const isPersonal = workspace.type === "personal";
  return (
    <span
      className={`status-pill ${isPersonal ? "" : "status-info"}`}
      title={
        isPersonal
          ? "Özel kişisel çalışma alanı — diğer üyelere kapalı"
          : `${workspace.name} ekip çalışma alanı (${ROLE_LABELS[workspace.role]})`
      }
    >
      {isPersonal ? (
        <Lock size={12} aria-hidden="true" />
      ) : (
        <Users size={12} aria-hidden="true" />
      )}
      <span>
        {workspace.name}
        {showRole && !isPersonal ? ` · ${ROLE_LABELS[workspace.role]}` : ""}
      </span>
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-6 px-4 gap-2.5">
      <div className="inline-flex items-center justify-center" style={{ color: "var(--muted)" }} aria-hidden="true">
        {icon}
      </div>
      <div className="max-w-md">
        <h3 className="m-0 text-base font-semibold">{title}</h3>
        <p className="m-0 mt-1 text-sm" style={{ color: "var(--muted)" }}>
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <button type="button" className="glass-btn glass-btn-primary mt-1" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function WorkspaceSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Veriler yükleniyor">
      <div className="wog-bento-grid wog-bento-grid-2">
        <div className="glass-panel p-5 flex flex-col gap-3">
          <div className="wog-skeleton h-6 w-40" />
          <div className="wog-skeleton h-28 w-full" />
        </div>
        <div className="glass-panel p-5 flex flex-col gap-3">
          <div className="wog-skeleton h-6 w-48" />
          <div className="wog-skeleton h-28 w-full" />
        </div>
      </div>
      <div className="glass-panel p-5 flex flex-col gap-3">
        <div className="wog-skeleton h-6 w-36" />
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="wog-skeleton h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 600,
  initialFocus,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
  initialFocus?: React.RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={value=>{if(!value)onClose();}}>
      <DialogContent showCloseButton={false} className="wog-glasscn-dialog" style={{maxWidth}}
        onOpenAutoFocus={event => {
          if (!initialFocus?.current) return;
          event.preventDefault();
          initialFocus.current.focus();
        }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={subtitle ? undefined : "sr-only"}>{subtitle || title}</DialogDescription>
          </div>
          <Button variant="glass" size="icon-sm" type="button" aria-label="Pencereyi kapat" onClick={onClose}>
            <X size={18}/>
          </Button>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalDialog open={open} title={title} onClose={onCancel} maxWidth={440}>
      <p className="m-0 text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
        {description}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2 mt-5">
        <button type="button" className="glass-btn" onClick={onCancel} disabled={busy}>
          Vazgeç
        </button>
        <button
          type="button"
          className={`glass-btn ${danger ? "glass-btn-danger" : "glass-btn-primary"}`}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? "İşleniyor…" : confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="wog-toast-stack" aria-live="polite">
      {toasts.map((toast) => {
        const surfaceClass =
          toast.tone === "positive"
            ? "surface-tint-positive"
            : toast.tone === "attention"
              ? "surface-tint-attention"
              : toast.tone === "danger"
                ? "surface-tint-danger"
                : "";
        return (
          <div
            key={toast.id}
            role={toast.tone === "danger" ? "alert" : "status"}
            className={`glass-elevated wog-toast ${surfaceClass}`}
          >
            <div className="flex-1 min-w-0">
              <p className="m-0 font-medium">{toast.text}</p>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  className="glass-btn glass-btn-sm mt-2"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              className="glass-btn glass-btn-ghost glass-btn-sm"
              aria-label="Bildirimi kapat"
              onClick={() => onDismiss(toast.id)}
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
