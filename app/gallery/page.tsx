import { notFound } from "next/navigation";
import Gallery from "@/components/extra/glass-gallery";
import Theme from "@/components/extra/theme";
import { demoAvailable, demoState } from "@/lib/server/demo";

export const dynamic="force-dynamic";
export const metadata={title:"Liquid Glass önizleme"};
export default function GalleryPage(){
  if(process.env.NODE_ENV!=="development" || !demoAvailable())notFound();
  const data=demoState("f181bc12-af5e-4b86-b615-e073adb9056c",state=>({
    user:{id:state.profile.id,name:state.profile.name,timezone:state.profile.timezone},
    workspaces:state.workspaces.map(w=>({...w,role:"viewer" as const})),records:state.records,
  }));
  return <Theme userId={data.user.id} demo initialAppearance={{ theme: "system", solid: false }}>
    <Gallery {...data}/>
  </Theme>;
}
