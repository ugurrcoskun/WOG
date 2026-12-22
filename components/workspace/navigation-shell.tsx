"use client";

import React, { useMemo, useRef, useState } from "react";
import { Button } from "@/components/glass/button";
import { Dock, DockLink, DockNav } from "@/components/glass/dock";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";
import { LiquidGlassOrb } from "@/components/ui/liquid-glass-orb";
import { Sidebar, SidebarProvider } from "@/components/glass/sidebar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetBody } from "@/components/glass/sheet";
import { NavigationBar, NavigationBarLeading, NavigationBarTrailing } from "@/components/glass/navigation-bar";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowUpRight,
  Award,
  Bookmark,
  Brain,
  Calendar,
  CheckSquare,
  ChevronDown,
  Clock,
  Compass,
  Database,
  Edit3,
  Ellipsis,
  ExternalLink,
  FileText,
  FolderKanban,
  Home,
  Layers3,
  Lock,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  Settings,
  Share2,
  Sliders,
  Sparkle,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import { formatRelativeDue, formatTimeRange, todayIsoDate, eventCoversDate } from "./date-utils";
import {
  KIND_LABELS,
  ROLE_LABELS,
  SECTION_FOR_KIND,
  buildScopedHref,
  canWriteWorkspace,
  getEntryStatusDisplay,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
  type WorkspaceUser,
} from "./types";
import { ModalDialog, ScopeBadge, StatusBadge } from "./ui-primitives";

const themeOptions = {
  light: { label: "Gündüz", icon: Sun },
  dark: { label: "Gece", icon: Moon },
};

type FloatingSidebarProps = {
  user: WorkspaceUser | null;
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo | null;
  section: string;
  demo: boolean;
  openTaskCount: number;
  themeMode: "light" | "dark";
  onToggleTheme: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onOpenSearch: () => void;
  onOpenCreate: (kind?: EntryKind) => void;
};

const sidebarGroups = [
  [
    { id: "today", label: "Bugün", icon: Sun },
    { id: "calendar", label: "Takvim", icon: Calendar },
    { id: "tasks", label: "Görevler", icon: CheckSquare },
    { id: "notes", label: "Notlar", icon: FileText },
    { id: "inbox", label: "Kayıtlar", icon: Layers3 },
    { id: "projects", label: "Projeler", icon: FolderKanban },
    { id: "applications", label: "Başvurular", icon: Award },
  ],
  [
    { id: "memory", label: "Hafıza", icon: Brain, personal: true },
    { id: "archive", label: "Sohbet arşivi", icon: MessageCircle, personal: true },
    { id: "opportunities", label: "Fırsatlar", icon: Sparkle },
  ],
];

const additionalSidebarLinks = [
  { id: "assistant", label: "Asistan", icon: Sparkles },
  { id: "voice", label: "Sesli kayıt", icon: Mic },
  { id: "search", label: "Arama", icon: Search },
  { id: "workspaces", label: "Ekipler", icon: Users },
  { id: "integrations", label: "Entegrasyonlar", icon: Sliders, personal: true },
  { id: "settings", label: "Ayarlar", icon: Settings, personal: true },
];

export function FloatingSidebar({
  user,
  workspaces,
  activeWorkspace,
  section,
  demo,
  openTaskCount,
  themeMode,
  onToggleTheme,
  onSelectWorkspace,
  onOpenSearch,
  onOpenCreate,
}: FloatingSidebarProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherTrigger = useRef<HTMLButtonElement>(null);
  const wsId = activeWorkspace?.id;
  const { label: themeLabel, icon: ThemeIcon } = themeOptions[themeMode];
  const isAdditionalActive =
    additionalSidebarLinks.some((item) => item.id === section) || section === "members";

  function closeSwitcher() {
    setSwitcherOpen(false);
    switcherTrigger.current?.focus();
  }

  return (
    <SidebarProvider className="wog-sidebar-provider">
      <Sidebar position="absolute" className="glass-panel wog-desktop-sidebar wog-sidebar-clear" aria-label="Ana gezinme">
        <div className="wog-sidebar-brand">
          <Link href={buildScopedHref("/today", wsId)} className="wog-chrome-wordmark" aria-label="WOG Ana Sayfa">
            <LiquidGlassOrb size="xs" interactive={false} className="wog-brand-orb">
              <Layers3 size={15} strokeWidth={1.7} />
            </LiquidGlassOrb>
            <span>WOG</span>
          </Link>
          <div className="flex items-center gap-1.5">
            {demo && <span className="wog-chrome-demo">Demo</span>}
            {canWriteWorkspace(activeWorkspace) && (
              <button
                type="button"
                className="wog-chrome-icon"
                onClick={() => onOpenCreate()}
                aria-label="Yeni kayıt ekle"
                title="Yeni kayıt ekle"
              >
                <Plus size={16} />
              </button>
            )}
          </div>
        </div>

        <div
          className="wog-sidebar-scope-slot"
          onKeyDown={(event) => {
            if (event.key === "Escape" && switcherOpen) closeSwitcher();
          }}
        >
          <button
            type="button"
            ref={switcherTrigger}
            className="wog-sidebar-scope"
            aria-expanded={switcherOpen}
            aria-haspopup="listbox"
            onClick={() => setSwitcherOpen(!switcherOpen)}
          >
            {activeWorkspace?.type === "team" ? <Users size={17} /> : <Lock size={16} />}
            <span className="truncate">{activeWorkspace?.name ?? "Çalışma alanı"}</span>
            <ChevronDown size={15} />
          </button>
          {switcherOpen && (
            <div
              className="glass-elevated absolute inset-x-0 top-full mt-1.5 p-1.5 z-30 grid"
              role="listbox"
              aria-label="Çalışma alanı seçin"
            >
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  role="option"
                  aria-selected={ws.id === wsId}
                  className="wog-nav-link w-full text-left"
                  onClick={() => {
                    onSelectWorkspace(ws.id);
                    closeSwitcher();
                  }}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {ws.type === "personal" ? <Lock size={14} /> : <Users size={14} />}
                    <span className="truncate">{ws.name}</span>
                  </span>
                  <small>{ws.type === "personal" ? "Özel" : ROLE_LABELS[ws.role]}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        <nav className="wog-nav-scroll wog-sidebar-links" aria-label="Bölümler">
          {sidebarGroups.map((group) => (
            <div key={group[0].id} className="wog-nav-group">
              {group.map(({ id, label, icon: Icon, personal }) => (
                <Link
                  key={id}
                  href={buildScopedHref("/" + id, personal ? null : wsId)}
                  aria-current={section === id ? "page" : undefined}
                  className="wog-nav-link"
                >
                  <Icon size={18} strokeWidth={1.65} />
                  <span className="truncate">{label}</span>
                  {id === "tasks" && openTaskCount > 0 && (
                    <span
                      className="ml-auto text-xs font-semibold tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {openTaskCount}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ))}
          <details className="wog-sidebar-more" open={isAdditionalActive || undefined}>
            <summary><Ellipsis size={18} strokeWidth={1.7} /><span>Daha fazla</span><ChevronDown size={14} /></summary>
            <div className="wog-nav-group">
              {additionalSidebarLinks.map(({ id, label, icon: Icon, personal }) => {
                const active = section === id || (id === "workspaces" && section === "members");
                return (
                  <Link
                    key={id}
                    href={buildScopedHref("/" + id, personal ? null : wsId)}
                    aria-current={active ? "page" : undefined}
                    className="wog-nav-link"
                  >
                    <Icon size={17} strokeWidth={1.6} /><span>{label}</span>
                  </Link>
                );
              })}
            </div>
          </details>
        </nav>

        <div className="wog-chrome-tools">
          {user && (
            <Link href="/settings" className="wog-sidebar-account" aria-label={user.name + ", hesap ayarları"}>
              <span className="wog-account-initial">{user.name.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>
              <span className="truncate">{user.name}</span>
            </Link>
          )}
          <button type="button" className="wog-chrome-icon" onClick={onOpenSearch} aria-label="Hızlı arama (Ctrl+K)">
            <Search size={16} />
          </button>
          <button
            type="button"
            className="wog-chrome-icon wog-theme-switch"
            onClick={onToggleTheme}
            title={themeLabel}
            aria-label={`Görünüm değiştir (${themeLabel})`}
          >
            <ThemeIcon size={15} aria-hidden />
            <span>{themeLabel}</span>
          </button>
        </div>
      </Sidebar>
    </SidebarProvider>
  );
}

function usesReferenceChrome(section: string) {
  return section === "applications" || section === "archive";
}

export function MobileNavigationChrome({
  user,
  workspaces,
  activeWorkspace,
  section,
  demo,
  themeMode,
  onToggleTheme,
  onSelectWorkspace,
  onOpenSearch,
  onOpenCreate,
}: {
  user: WorkspaceUser | null;
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo | null;
  section: string;
  demo: boolean;
  themeMode: "light" | "dark";
  onToggleTheme: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onOpenSearch: () => void;
  onOpenCreate: (kind?: EntryKind) => void;
}) {
  const { label: themeLabel, icon: ThemeIcon } = themeOptions[themeMode];
  const [scopeSheetOpen, setScopeSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const scopeTrigger = useRef<HTMLButtonElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const wsId = activeWorkspace?.id;
  const referenceChrome = usesReferenceChrome(section);

  const moreLinks = [
    ...(referenceChrome ? [
      { id: "calendar", label: "Takvim", href: buildScopedHref("/calendar", wsId), icon: <Calendar size={18} /> },
      { id: "inbox", label: "Kayıtlar", href: buildScopedHref("/inbox", wsId), icon: <Bookmark size={18} /> },
    ] : []),
    { id: "tasks", label: "Görevler", href: buildScopedHref("/tasks", wsId), icon: <CheckSquare size={18} /> },
    { id: "notes", label: "Notlar", href: buildScopedHref("/notes", wsId), icon: <FileText size={18} /> },
    { id: "projects", label: "Projeler", href: buildScopedHref("/projects", wsId), icon: <FolderKanban size={18} /> },
    { id: "applications", label: "Başvurular", href: buildScopedHref("/applications", wsId), icon: <Award size={18} /> },
    { id: "opportunities", label: "Fırsatlar", href: buildScopedHref("/opportunities", wsId), icon: <Compass size={18} /> },
    { id: "voice", label: "Sesli Kayıt", href: buildScopedHref("/voice", wsId), icon: <Mic size={18} /> },
    { id: "assistant", label: "WOG AI Asistan", href: buildScopedHref("/assistant", wsId), icon: <Sparkles size={18} /> },
    { id: "archive", label: "Sohbet Arşivi (Özel)", href: "/archive", icon: <Archive size={18} /> },
    { id: "workspaces", label: "Ekipler & Üyeler", href: buildScopedHref("/workspaces", wsId), icon: <Users size={18} /> },
    { id: "search", label: "Kapsamlı Arama", href: buildScopedHref("/search", wsId), icon: <Search size={18} /> },
    { id: "integrations", label: "Entegrasyonlar", href: "/integrations", icon: <Sliders size={18} /> },
    { id: "settings", label: "Ayarlar", href: "/settings", icon: <Settings size={18} /> },
  ];

  return (
    <>
      {referenceChrome ? (
        <>
          <NavigationBar
            title="WOG"
            titleDisplayMode="inline"
            className="wog-mobile-topbar wog-reference-topbar"
          >
            <NavigationBarLeading className="wog-mobile-brand">
              <Link href={buildScopedHref("/today", wsId)} className="wog-chrome-wordmark" aria-label="WOG Ana Sayfa">
                WOG
              </Link>
              {demo && <span className="wog-chrome-demo">Demo</span>}
              <button
                type="button"
                className="wog-mobile-scope"
                ref={scopeTrigger}
                onClick={() => setScopeSheetOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={scopeSheetOpen}
                aria-label="Çalışma alanı değiştir"
              >
                <span>{activeWorkspace?.type === "personal" ? "Kişisel" : activeWorkspace?.name ?? "Alan"}</span>
                <ChevronDown size={13} />
              </button>
            </NavigationBarLeading>
            <NavigationBarTrailing className="wog-mobile-tools">
              <Button
                type="button"
                variant="glass"
                size="icon"
                className="wog-mobile-control"
                title={`Görünüm: ${themeLabel}`}
                aria-label={`Görünüm değiştir (${themeLabel})`}
                onClick={onToggleTheme}
              >
                <ThemeIcon size={19} strokeWidth={1.65} aria-hidden />
              </Button>
              <Button
                type="button"
                variant="glass"
                size="icon"
                className="wog-mobile-control"
                aria-label="Arama aç"
                onClick={onOpenSearch}
              >
                <Search size={19} strokeWidth={1.65} />
              </Button>
              <Button
                type="button"
                variant="glass"
                size="icon"
                className="wog-mobile-control"
                ref={menuTrigger}
                aria-label="Tüm modüller menüsü"
                aria-haspopup="dialog"
                aria-expanded={moreSheetOpen}
                onClick={() => setMoreSheetOpen(true)}
              >
                <Ellipsis size={21} strokeWidth={1.75} />
              </Button>
            </NavigationBarTrailing>
          </NavigationBar>

          <Dock className="wog-mobile-dock-wrap wog-reference-dock-wrap">
            <WogLiquidLens
              tone="dock"
              borderRadius="31px"
              refraction={1.42}
              bevel={0.25}
              frost={3.5}
              edgeHighlight={0.98}
              className="wog-dock-lens"
            >
              <DockNav className="wog-mobile-dock wog-reference-dock" aria-label="Mobil hızlı erişim">
                <DockLink asChild>
                  <Link href={buildScopedHref("/today", wsId)} className="wog-dock-item">
                    <Calendar size={22} strokeWidth={1.65} /><span>Bugün</span>
                  </Link>
                </DockLink>
                <DockLink asChild active={section === "applications"}>
                  <Link href={buildScopedHref("/applications", wsId)} className="wog-dock-item">
                    <Layers3 size={22} strokeWidth={1.65} /><span>Başvurular</span>
                  </Link>
                </DockLink>
                <DockLink asChild active={section === "archive"} aria-current={section === "archive" ? "location" : undefined}>
                  <Link href="/memory" className="wog-dock-item">
                    <Database size={22} strokeWidth={1.65} /><span>Hafıza</span>
                  </Link>
                </DockLink>
                <DockLink asChild>
                  <Link href={buildScopedHref("/assistant", wsId)} className="wog-dock-item">
                    <Sparkle size={22} strokeWidth={1.65} /><span>Asistan</span>
                  </Link>
                </DockLink>
              </DockNav>
            </WogLiquidLens>
          </Dock>
        </>
      ) : (
        <>
          <NavigationBar title="WOG" titleDisplayMode="inline" className="glass-panel wog-mobile-topbar">
            <NavigationBarLeading className="flex items-center gap-2 min-w-0">
              <Link href={buildScopedHref("/today", wsId)} className="wog-wordmark text-base">
                <Layers3 size={19} />
                <span>WOG</span>
              </Link>
              {demo && <StatusBadge label="DEMO" tone="attention" icon={null} />}
              <button
                type="button"
                className="glass-btn glass-btn-sm max-w-[148px]"
                ref={scopeTrigger}
                onClick={() => setScopeSheetOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={scopeSheetOpen}
                aria-label="Çalışma alanı değiştir"
              >
                {activeWorkspace?.type === "team" ? <Users size={13} /> : <Lock size={13} />}
                <span className="truncate">{activeWorkspace?.type === "personal" ? "Kişisel" : activeWorkspace?.name ?? "Alan"}</span>
                <ChevronDown size={13} />
              </button>
            </NavigationBarLeading>

            <NavigationBarTrailing className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                className="glass-icon-btn"
                aria-label="Arama aç"
                onClick={onOpenSearch}
              >
                <Search size={17} />
              </button>
              {canWriteWorkspace(activeWorkspace) && (
                <button
                  type="button"
                  className="glass-icon-btn"
                  style={{ background: "var(--action)", color: "var(--action-ink)" }}
                  aria-label="Yeni kayıt oluştur"
                  onClick={() => onOpenCreate()}
                >
                  <Plus size={18} />
                </button>
              )}
              <button
                type="button"
                className="glass-icon-btn"
                ref={menuTrigger}
                aria-label="Tüm modüller menüsü"
                aria-haspopup="dialog"
                aria-expanded={moreSheetOpen}
                onClick={() => setMoreSheetOpen(true)}
              >
                <Menu size={18} />
              </button>
            </NavigationBarTrailing>
          </NavigationBar>

          {/* Mobile Floating Glass Bottom Dock */}
          <Dock className="wog-mobile-dock-wrap" data-liquid-lens="dock">
            <WogLiquidLens
              tone="dock"
              borderRadius="32px"
              refraction={1.42}
              bevel={0.25}
              frost={3.5}
              edgeHighlight={0.98}
              className="wog-dock-lens"
            >
              <DockNav className="glass-elevated wog-mobile-dock" aria-label="Mobil hızlı erişim">
                <DockLink asChild active={section === "today"}><Link href={buildScopedHref("/today", wsId)} className="wog-dock-item"><Home size={21} /><span>Bugün</span></Link></DockLink>
                <DockLink asChild active={section === "applications"}><Link href={buildScopedHref("/applications", wsId)} className="wog-dock-item"><Award size={21} /><span>Başvurular</span></Link></DockLink>
                <DockLink asChild active={section === "memory"}><Link href="/memory" className="wog-dock-item"><Brain size={21} /><span>Hafıza</span></Link></DockLink>
                <DockLink asChild active={section === "assistant"}><Link href={buildScopedHref("/assistant", wsId)} className="wog-dock-item"><Sparkles size={21} /><span>Asistan</span></Link></DockLink>
              </DockNav>
            </WogLiquidLens>
          </Dock>
        </>
      )}

      {/* Mobile Workspace Switcher Sheet */}
      <Sheet open={scopeSheetOpen} onOpenChange={setScopeSheetOpen}>
        <SheetContent side="bottom" onCloseAutoFocus={event => {
          if (scopeTrigger.current?.isConnected) {
            event.preventDefault();
            scopeTrigger.current.focus();
          }
        }}><SheetHeader><SheetTitle>Çalışma Alanı Seçin</SheetTitle><SheetDescription>Kişisel alanınız özeldir; ekip alanlarında yalnızca o ekibe ait ortak kayıtlar görünür.</SheetDescription></SheetHeader><SheetBody>
        <div className="flex flex-col gap-2">
          {workspaces.map((ws) => {
            const active = ws.id === activeWorkspace?.id;
            return (
              <button
                key={ws.id}
                type="button"
                className={`glass-card glass-card-interactive flex items-center justify-between p-3.5 text-left ${
                  active ? "surface-tint-team" : ""
                }`}
                onClick={() => {
                  onSelectWorkspace(ws.id);
                  setScopeSheetOpen(false);
                }}
              >
                <span className="inline-flex items-center gap-2.5 font-semibold">
                  {ws.type === "personal" ? <Lock size={16} /> : <Users size={16} />}
                  <span>{ws.name}</span>
                </span>
                <StatusBadge
                  label={ws.type === "personal" ? "Özel" : ROLE_LABELS[ws.role]}
                  tone={active ? "info" : "neutral"}
                  icon={null}
                />
              </button>
            );
          })}
          <Link
            href={buildScopedHref("/workspaces", wsId)}
            className="glass-btn justify-center mt-2"
            onClick={() => setScopeSheetOpen(false)}
          >
            <Users size={16} /> Ekipleri ve davetleri yönet
          </Link>
        </div>
      </SheetBody></SheetContent></Sheet>

      {/* Mobile More Menu Sheet */}
      <Sheet open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
        <SheetContent side="bottom" onCloseAutoFocus={event => {
          if (menuTrigger.current?.isConnected) {
            event.preventDefault();
            menuTrigger.current.focus();
          }
        }}><SheetHeader><SheetTitle>Tüm Modüller</SheetTitle><SheetDescription>{user ? `${user.name} · ${user.timezone}` : "Gezinme menüsü"}</SheetDescription></SheetHeader><SheetBody>
        <div className={referenceChrome ? "wog-sheet-links" : "grid grid-cols-2 gap-2.5"}>
          {moreLinks.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={referenceChrome ? "wog-sheet-link" : `glass-card glass-card-interactive flex items-center gap-2.5 p-3 text-sm font-medium ${
                section === item.id ? "surface-tint-team" : ""
              }`}
              aria-current={referenceChrome && section === item.id ? "page" : undefined}
              onClick={() => setMoreSheetOpen(false)}
            >
              {item.icon}
              <span className="min-w-0 break-words leading-snug">{item.label}</span>
            </Link>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 mt-4 pt-3" style={{ borderTop: "1px solid var(--divider)" }}>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Görünüm: {themeLabel}
          </span>
          <button type="button" className="glass-btn glass-btn-sm" onClick={onToggleTheme}>
            <ThemeIcon size={14} aria-hidden /> Temayı değiştir
          </button>
        </div>
      </SheetBody></SheetContent></Sheet>
    </>
  );
}

export function DesktopRightRail({
  activeWorkspace,
  records,
  timezone,
  inspectedEntry,
  customDetailSlot,
  onClearInspected,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
  onCloseRail,
}: {
  activeWorkspace: WorkspaceInfo | null;
  records: WorkspaceEntry[];
  timezone: string;
  inspectedEntry: WorkspaceEntry | null;
  customDetailSlot?: React.ReactNode;
  onClearInspected: () => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
  onCloseRail: () => void;
}) {
  const router = useRouter();
  const [promptText, setPromptText] = useState("");
  const todayStr = useMemo(() => todayIsoDate(timezone), [timezone]);

  const todayEvents = useMemo(
    () =>
      records
        .filter((r) => r.kind === "event" && eventCoversDate(r.starts_at, r.ends_at, todayStr, timezone))
        .sort((a, b) => Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "")),
    [records, todayStr, timezone]
  );

  function submitQuickPrompt(event: React.FormEvent) {
    event.preventDefault();
    const clean = promptText.trim();
    const href = buildScopedHref("/assistant", activeWorkspace?.id, {
      prompt: clean || null,
    });
    router.push(href);
  }

  if (customDetailSlot) {
    return (
      <aside className="glass-panel wog-desktop-rail" aria-label="Detay paneli">
        {customDetailSlot}
      </aside>
    );
  }

  if (inspectedEntry) {
    const statusDisplay = getEntryStatusDisplay(inspectedEntry);
    const canWrite = canWriteWorkspace(activeWorkspace);
    return (
      <aside className="glass-panel wog-desktop-rail justify-between" aria-label="Seçili kayıt detayı">
        <div className="flex flex-col gap-3.5 overflow-y-auto pr-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              {KIND_LABELS[inspectedEntry.kind]} Detayı
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="glass-btn glass-btn-ghost glass-btn-sm"
                onClick={onClearInspected}
              >
                WOG AI’a dön
              </button>
              <button
                type="button"
                className="glass-icon-btn"
                style={{ width: 32, height: 32 }}
                aria-label="Yan paneli kapat"
                onClick={onCloseRail}
              >
                <PanelRightClose size={15} />
              </button>
            </div>
          </div>

          <div>
            <h3 className="m-0 text-lg font-bold leading-snug">{inspectedEntry.title}</h3>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <StatusBadge label={statusDisplay.label} tone={statusDisplay.tone} />
              <ScopeBadge workspace={activeWorkspace} />
            </div>
          </div>

          {inspectedEntry.kind === "event" && (
            <div className="glass-card p-3 text-sm flex items-center gap-2">
              <Clock size={15} style={{ color: "var(--action)" }} />
              <span className="tabular-nums">
                {formatTimeRange(inspectedEntry.starts_at, inspectedEntry.ends_at, timezone)}
              </span>
            </div>
          )}

          {inspectedEntry.due_at && (
            <div className="glass-card p-3 text-sm flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>Son tarih</span>
              <strong className="tabular-nums">
                {formatRelativeDue(inspectedEntry.due_at, timezone).text}
              </strong>
            </div>
          )}

          {inspectedEntry.url && (
            <a
              href={inspectedEntry.url}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-card glass-card-interactive p-3 text-sm flex items-center justify-between gap-2"
            >
              <span className="truncate">{inspectedEntry.url}</span>
              <ExternalLink size={15} className="shrink-0" />
            </a>
          )}

          <div className="glass-card p-3.5 text-sm leading-relaxed whitespace-pre-wrap">
            {inspectedEntry.body ? (
              inspectedEntry.body
            ) : (
              <span style={{ color: "var(--muted)" }}>Ek açıklama girilmemiş.</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3" style={{ borderTop: "1px solid var(--divider)" }}>
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary glass-btn-sm flex-1"
              onClick={() => onEditEntry(inspectedEntry)}
            >
              <Edit3 size={14} /> Düzenle
            </button>
          )}
          {["application", "note", "capture", "project"].includes(inspectedEntry.kind) &&
            activeWorkspace && (
              <Link
                href={buildScopedHref("/documents", activeWorkspace.id, {
                  record: inspectedEntry.id,
                  from: SECTION_FOR_KIND[inspectedEntry.kind],
                })}
                className="glass-btn glass-btn-sm"
              >
                <FileText size={14} /> Belgeler
              </Link>
            )}
          <button
            type="button"
            className="glass-btn glass-btn-sm"
            onClick={() => onShareEntry(inspectedEntry)}
          >
            <Share2 size={14} /> Kopyala
          </button>
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-danger glass-btn-sm"
              onClick={() => onDeleteEntry(inspectedEntry)}
              aria-label="Kaydı sil"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside className="glass-panel wog-desktop-rail justify-between" aria-label="WOG AI Asistan paneli">
      <div className="flex flex-col gap-3.5 overflow-y-auto pr-1">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 font-bold text-base">
            <LiquidGlassOrb size="xs" interactive={false}>
              <Sparkles size={13} strokeWidth={2} />
            </LiquidGlassOrb>
            <span>WOG AI</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href={buildScopedHref("/assistant", activeWorkspace?.id)}
              className="glass-btn glass-btn-sm"
            >
              Tam ekran
            </Link>
            <button
              type="button"
              className="glass-icon-btn"
              style={{ width: 32, height: 32 }}
              aria-label="Asistan panelini gizle"
              onClick={onCloseRail}
            >
              <PanelRightClose size={15} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ScopeBadge workspace={activeWorkspace} />
        </div>

        <section className="wog-assistant-rail-section" aria-label="Hızlı komutlar">
          <p className="wog-assistant-rail-label">Hızlı komutlar</p>
          <Link
            href={buildScopedHref("/assistant", activeWorkspace?.id, {
              prompt:
                activeWorkspace?.type === "team"
                  ? `Yarın 14:00'te 30 dakika ${activeWorkspace.name} toplantısı`
                  : "Yarın 14:00'te 30 dakika değerlendirme toplantısı; sunum fikrini not al",
            })}
            className="wog-assistant-prompt-row"
          >
            <span>
              {activeWorkspace?.type === "team"
                ? `${activeWorkspace.name} toplantısı planla`
                : "Toplantı ve not önerisi oluştur"}
            </span>
            <ArrowUpRight size={15} className="shrink-0" style={{ color: "var(--muted)" }} />
          </Link>
          <Link
            href={buildScopedHref("/assistant", activeWorkspace?.id, {
              prompt:
                activeWorkspace?.type === "team"
                  ? `${activeWorkspace.name} ekibindeki açık görevleri ve bugünkü programı özetle.`
                  : "Bugünkü programımı, açık görevlerimi ve yaklaşan başvuru tarihlerini özetle.",
            })}
            className="wog-assistant-prompt-row"
          >
            <span>
              {activeWorkspace?.type === "team" ? "Ekip durumunu özetle" : "Günlük plan ve görev özeti"}
            </span>
            <ArrowUpRight size={15} className="shrink-0" style={{ color: "var(--muted)" }} />
          </Link>
        </section>

        {todayEvents.length > 0 && (
          <section className="wog-assistant-rail-section" aria-label="Bugün sırada">
            <p className="wog-assistant-rail-label">Bugün sırada</p>
            {todayEvents.slice(0, 3).map((ev) => (
              <Button key={ev.id} asChild variant="ghost" className="wog-assistant-agenda">
                <Link href={buildScopedHref("/calendar", activeWorkspace?.id, { record: ev.id })}>
                  <Calendar size={16} />
                  <span>
                    <strong>{ev.title}</strong>
                    <small>{formatTimeRange(ev.starts_at, ev.ends_at, timezone)}</small>
                  </span>
                </Link>
              </Button>
            ))}
          </section>
        )}
      </div>

      {/* Bottom Glass Prompt Composer -> Links to /assistant?prompt=... */}
      <WogLiquidLens
        tone="capsule"
        borderRadius="30px"
        refraction={1.32}
        bevel={0.26}
        frost={3}
        edgeHighlight={0.96}
        className="wog-assistant-composer-lens mt-3"
      >
        <form onSubmit={submitQuickPrompt} className="wog-assistant-composer flex items-center gap-2">
          <input
            type="text"
            className="glass-input text-sm"
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            placeholder="Konuş ya da komut yaz…"
            aria-label="WOG AI hızlı komut girişi"
          />
          <Link
            href={buildScopedHref("/voice", activeWorkspace?.id)}
            className="glass-icon-btn"
            aria-label="Sesli komut kaydet"
            title="Sesli komut kaydet"
          >
            <Mic size={16} />
          </Link>
          <button
            type="submit"
            className="glass-icon-btn"
            style={{ background: "var(--action)", color: "var(--action-ink)" }}
            aria-label="Asistana gönder"
          >
            <Send size={15} />
          </button>
        </form>
      </WogLiquidLens>
    </aside>
  );
}

export function RailToggleButton({
  railOpen,
  onToggle,
}: {
  railOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="glass-btn glass-btn-sm wog-rail-toggle"
      onClick={onToggle}
      aria-pressed={railOpen}
      title={railOpen ? "Sağ paneli gizle" : "WOG AI panelini göster"}
    >
      {railOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
      <span>{railOpen ? "Paneli gizle" : "WOG AI"}</span>
    </button>
  );
}

export function QuickCommandModal({
  open,
  records,
  activeWorkspace,
  onClose,
  onSelectEntry,
  onCreateKind,
}: {
  open: boolean;
  records: WorkspaceEntry[];
  activeWorkspace: WorkspaceInfo | null;
  onClose: () => void;
  onSelectEntry: (entry: WorkspaceEntry) => void;
  onCreateKind: (kind: EntryKind) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return records.slice(0, 6);
    return records
      .filter(
        (r) =>
          r.title.toLocaleLowerCase("tr").includes(q) ||
          r.body.toLocaleLowerCase("tr").includes(q) ||
          (r.url ?? "").toLocaleLowerCase("tr").includes(q)
      )
      .slice(0, 8);
  }, [records, query]);

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        setQuery("");
        onClose();
      }}
      title="Hızlı Arama ve Komut"
      subtitle={
        activeWorkspace
          ? `${activeWorkspace.name} kapsamındaki kayıtlar içinde arayın veya yeni kayıt başlatın.`
          : undefined
      }
      maxWidth={580}
      initialFocus={searchInput}
    >
      <div className="flex flex-col gap-3">
        <input
          ref={searchInput}
          type="search"
          className="glass-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Başlık, içerik veya URL ara…"
          aria-label="Hızlı arama sorgusu"
        />

        {canWriteWorkspace(activeWorkspace) && (
          <div className="flex flex-wrap gap-1.5">
            {(["task", "event", "note", "capture", "application"] as EntryKind[]).map((k) => (
              <button
                key={k}
                type="button"
                className="glass-btn glass-btn-sm"
                onClick={() => {
                  setQuery("");
                  onClose();
                  onCreateKind(k);
                }}
              >
                <Plus size={13} /> Yeni {KIND_LABELS[k]}
              </button>
            ))}
          </div>
        )}

        <div className="ws-list max-h-72 overflow-y-auto">
          {hits.length === 0 ? (
            <p className="m-0 py-4 text-center text-sm" style={{ color: "var(--muted)" }}>
              Eşleşen kayıt bulunamadı.
            </p>
          ) : (
            hits.map((entry) => {
              const targetSection = SECTION_FOR_KIND[entry.kind];
              return (
                <button
                  key={entry.id}
                  type="button"
                  className="glass-card glass-card-interactive ws-item-row text-left"
                  onClick={() => {
                    setQuery("");
                    onClose();
                    onSelectEntry(entry);
                    router.push(buildScopedHref(`/${targetSection}`, activeWorkspace?.id));
                  }}
                >
                  <div className="min-w-0">
                    <div className="ws-item-title">{entry.title}</div>
                    <div className="ws-item-meta">
                      <span>{KIND_LABELS[entry.kind]}</span>
                      {entry.body && (
                        <span className="truncate max-w-[320px]">{entry.body}</span>
                      )}
                    </div>
                  </div>
                  <StatusBadge
                    label={getEntryStatusDisplay(entry).label}
                    tone={getEntryStatusDisplay(entry).tone}
                    icon={null}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="flex justify-between items-center pt-2" style={{ borderTop: "1px solid var(--divider)" }}>
          <Link
            href={buildScopedHref("/search", activeWorkspace?.id, { q: query.trim() || null })}
            className="text-xs font-semibold"
            style={{ color: "var(--action)" }}
            onClick={() => {
              setQuery("");
              onClose();
            }}
          >
            Gelişmiş arama ekranına git →
          </Link>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            ESC ile kapat
          </span>
        </div>
      </div>
    </ModalDialog>
  );
}
