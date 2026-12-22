import { notFound, redirect } from "next/navigation";
import { uuid } from "@/lib/shared/model";

export default async function MembersPage({params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  if(!uuid.safeParse(id).success) notFound();
  redirect("/workspaces?workspace="+id);
}
