import { redirect } from "next/navigation";
import Share from "@/components/extra/share";
import { getSession } from "@/lib/server/session";

export const metadata = {title:"Paylaşılan kaydı ekle"};
export default async function SharePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  if(!await getSession()) redirect("/login");
  const query=await searchParams;
  const value=(key:string,limit:number)=>typeof query[key]==="string" ? query[key].slice(0,limit) : "";
  return <Share title={value("title",180)} text={value("text",6000)} link={value("url",2048)}/>;
}
