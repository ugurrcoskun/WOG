"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAppearance } from "./theme";
import { FloatingSidebar, MobileNavigationChrome, DesktopRightRail } from "@/components/workspace/navigation-shell";
import { TodayView } from "@/components/workspace/views/today-view";
import type { WorkspaceEntry, WorkspaceInfo, WorkspaceUser } from "@/components/workspace/types";

export default function GlassGallery({user, workspaces, records}:{
  user:WorkspaceUser;workspaces:WorkspaceInfo[];records:WorkspaceEntry[];
}){
  const router=useRouter();
  const { resolvedMode, toggle } = useAppearance();
  const [selected,setSelected]=useState(workspaces[0].id);
  const [detail,setDetail]=useState<WorkspaceEntry|null>(null);
  const [rail,setRail]=useState(true);
  const activeWorkspace=workspaces.find(w=>w.id===selected) ?? workspaces[0];
  const visible=records.filter(r=>r.workspace_id===activeWorkspace.id);
  const nav={
    user,workspaces,activeWorkspace,section:"today",demo:true,themeMode:resolvedMode,
    onToggleTheme:toggle,onSelectWorkspace:(id:string)=>{setSelected(id);setDetail(null);},
    onOpenSearch:()=>{router.push("/login");},onOpenCreate:()=>{router.push("/login");},
  };
  return <div className="wog-app-shell" data-rail={rail?"open":"closed"}>
    <FloatingSidebar {...nav} openTaskCount={visible.filter(r=>r.kind==="task" && r.status!=="done").length} />
    <MobileNavigationChrome {...nav}/>
    <main className="wog-main-stage">
      <TodayView user={user} activeWorkspace={activeWorkspace} records={visible} members={[]} timezone={user.timezone}
        onOpenSearch={nav.onOpenSearch} onOpenCreate={nav.onOpenCreate} onInspectEntry={setDetail} onEditEntry={setDetail}
        onToggleTask={async()=>{router.push("/login");}} onQuickCreateTask={async()=>{router.push("/login");}}/>
    </main>
    <DesktopRightRail activeWorkspace={activeWorkspace} records={visible} timezone={user.timezone} inspectedEntry={detail}
      onClearInspected={()=>setDetail(null)} onCloseRail={()=>setRail(false)}
      onEditEntry={nav.onOpenCreate} onShareEntry={nav.onOpenCreate} onDeleteEntry={nav.onOpenCreate}/>
  </div>;
}
