import { notFound, redirect } from "next/navigation";
import WorkspaceApp from "@/components/workspace/workspace-app";
import ArchivePanel from "@/components/archive/archive-panel";
import MemoryPanel from "@/components/archive/memory-panel";
import Assistant from "@/components/extra/assistant";
import Integrations from "@/components/extra/integrations";
import Onboarding from "@/components/extra/onboarding";
import Settings from "@/components/extra/settings";
import Theme from "@/components/extra/theme";
import { getSession } from "@/lib/server/session";

const labels: Record<string,string> = {
  today:"Bugün",calendar:"Takvim",tasks:"Görevler",notes:"Notlar",inbox:"Kayıtlar",projects:"Projeler",
  applications:"Başvurular",opportunities:"Fırsatlar",memory:"Hafıza",archive:"Sohbet arşivi",assistant:"Asistan",
  voice:"Sesli kayıt",integrations:"Entegrasyonlar",settings:"Ayarlar",search:"Arama",workspaces:"Ekipler",
  onboarding:"Hoş geldin",
};
type PageProps = {params:Promise<{section:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export async function generateMetadata({params}:PageProps) {
  const {section}=await params;
  return {title:labels[section] ?? "WOG"};
}
export default async function SectionPage({params,searchParams}:PageProps) {
  const {section}=await params;
  if (!Object.hasOwn(labels,section)) notFound();
  const session=await getSession();
  if(!session) redirect(section === "applications" || section === "archive" ? "/login?next=" + section : "/login");
  const query=await searchParams;
  const prompt=typeof query.prompt==="string" ? query.prompt.slice(0,6000) : "";
  const demo=session.mode==="demo";
  const child = (() => {
    switch(section){
      case "archive": return <ArchivePanel demo={demo}/>;
      case "memory": return <MemoryPanel demo={demo}/>;
      case "assistant": return <Assistant timezone={session.user.timezone} initialPrompt={prompt}/>;
      case "voice": return <Assistant timezone={session.user.timezone} voice/>;
      case "integrations": return <Integrations/>;
      case "settings": return <Settings/>;
      case "onboarding": return <Onboarding/>;
    }
  })();
  return <Theme key={session.user.id} userId={session.user.id} demo={demo} initialAppearance={session.appearance}>
    <WorkspaceApp section={section} demo={demo}>{child}</WorkspaceApp>
  </Theme>;
}
