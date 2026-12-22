import { notFound,redirect } from "next/navigation";
import WorkspaceApp from "@/components/workspace/workspace-app";
import Documents from "@/components/extra/documents";
import Theme from "@/components/extra/theme";
import { getSession } from "@/lib/server/session";
import { uuid } from "@/lib/shared/model";

export const metadata={title:"Belgeler"};
export default async function DocumentsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const session=await getSession();
  if(!session)redirect("/login");
  const query=await searchParams;
  const workspace=uuid.safeParse(query.workspace);
  const record=uuid.safeParse(query.record);
  if(!workspace.success || !record.success)notFound();
  const source=typeof query.from==="string" && ["applications","notes","inbox","projects"].includes(query.from) ? query.from : "applications";
  const returnTo="/"+source+"?workspace="+workspace.data+"&record="+record.data;
  const demo = session.mode === "demo";
  return <Theme key={session.user.id} userId={session.user.id} demo={demo} initialAppearance={session.appearance}>
    <WorkspaceApp section="documents" demo={demo}>
      <Documents workspace={workspace.data} record={record.data} demo={demo} returnTo={returnTo}/>
    </WorkspaceApp>
  </Theme>;
}
