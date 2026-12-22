import { describe, expect, it } from "vitest";
import { planActions } from "@/lib/shared/agent";
import type { Workspace } from "@/lib/shared/model";

const team = "67ea4f5b-cf41-4ad4-b7bf-d8adf122f1c9";
const personal = "6f45d6f7-0aa9-46e2-a600-79ba7dfd6b12";
const scopes:Workspace[]=[
  {id:personal,name:"Kişisel alan",type:"personal",role:"owner"},
  {id:team,name:"Stüdyo",type:"team",role:"member"},
];
const now=new Date("2026-12-22T10:30:00Z");

describe("mixed-scope review",()=>{
  it("keeps the private clause out of the team event and resolves tomorrow in the user zone",()=>{
    const items=planActions("Yarın 15'te 45 dakika Stüdyo toplantısı ve Erasmus fikrini not al",scopes,"Europe/Istanbul",now);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({kind:"event",workspace_id:team,starts_at:"2026-12-23T12:00:00.000Z",ends_at:"2026-12-23T12:45:00.000Z"});
    expect(items[0].title).not.toContain("Erasmus");
    expect(items[1]).toMatchObject({kind:"note",workspace_id:personal});
  });
  it("leaves unknown teams and incomplete times for review",()=>{
    const [item]=planActions("Yarın Ar-Ge ekibi toplantısı",scopes,"Europe/Istanbul",now);
    expect(item.workspace_id).toBeNull();
    expect(item.starts_at).toBeNull();
    expect(item.ends_at).toBeNull();
    expect(item.problems).toContain("Hedef alanı seç.");
  });
  it("returns no actions for unrelated chat",()=>{
    expect(planActions("Merhaba, nasılsın?",scopes,"Europe/Istanbul",now)).toEqual([]);
  });
});
