import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { request } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const local = JSON.parse(execFileSync("npm", ["exec","--yes","supabase@3.7.0","--","status","-o","json"], {
  encoding:"utf8", stdio:["ignore","pipe","ignore"],
}));
const url = new URL(local.API_URL);
if (!["localhost","127.0.0.1"].includes(url.hostname) || url.port !== "55321") {
  throw new Error("Refusing to run synthetic writes outside the WOG local Supabase stack on port 55321.");
}
const key = local.PUBLISHABLE_KEY ?? local.ANON_KEY;
const secret = local.SECRET_KEY ?? local.SERVICE_ROLE_KEY;
const db = createClient(url.href,key,{auth:{persistSession:false,autoRefreshToken:false}});
const admin = createClient(url.href,secret,{auth:{persistSession:false,autoRefreshToken:false}});
const appURL = "http://127.0.0.1:3209";
const processEnv = {...process.env, WOG_DEMO_ENABLED:"0",NEXT_TELEMETRY_DISABLED:"1",
  NEXT_PUBLIC_SUPABASE_URL:url.href, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key,SUPABASE_SECRET_KEY:secret,
  APP_ENCRYPTION_KEY:randomBytes(32).toString("base64"),CRON_SECRET:randomBytes(24).toString("hex"),
};
const app = spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3209"],
  {env:processEnv,stdio:["ignore","ignore","inherit"]});
const run = randomUUID().slice(0,8);
const emails = ["alice","bob","cem"].map(name=>name+"-"+run+"@example.test");
const ids = [];
const sessions = [];

async function until(check) {
  for (let i=0;i<80;i++) {
    const result=await check().catch(()=>null);
    if(result) return result;
    await wait(350);
  }
  throw new Error("Timed out waiting for isolated WOG test service");
}
async function tokenFor(email) {
  return until(async()=>{
    const mailbox=await fetch("http://127.0.0.1:55324/api/v1/messages");
    const json=await mailbox.json();
    const item=json.messages?.find(message=>message.To.some(recipient=>recipient.Address===email));
    if(!item)return null;
    const mail=await (await fetch("http://127.0.0.1:55324/api/v1/message/"+item.ID)).json();
    return (mail.Text || mail.HTML || "").match(/\b\d{6}\b/)?.[0];
  });
}
function expectStatus(response, status, context) {
  assert.equal(response.status(),status,context);
}
async function auth(email) {
  const response=await admin.auth.admin.createUser({email,email_confirm:true});
  assert.ok(response.data.user, "synthetic Auth user created");
  ids.push(response.data.user.id);
  const session=await request.newContext({baseURL:appURL,extraHTTPHeaders:{origin:appURL}});
  sessions.push(session);
  expectStatus(await session.post("/api/auth",{data:{action:"request",email}}),200,"OTP requested");
  const code=await tokenFor(email);
  expectStatus(await session.post("/api/auth",{data:{action:"verify",email,code}}),200,"OTP verified");
  const profile=await session.get("/api/workspace");
  expectStatus(profile,200,"workspace available after OTP");
  const initial=await profile.json();
  const own=initial.workspaces.find(w=>w.type==="personal");
  assert.ok(own,"personal workspace provisioned");
  return {session, own, user:initial.user};
}
function call(session, action) { return session.post("/api/workspace",{data:action}); }

try {
  await until(async()=> (await fetch(appURL+"/api/health")).ok);
  const registration = await db.auth.signUp({email:"public-"+run+"@example.test",password:randomBytes(16).toString("hex")});
  assert.ok(registration.error,"public signup is closed");
  const alice=await auth(emails[0]);
  const bob=await auth(emails[1]);
  const cem=await auth(emails[2]);
  const created=await call(alice.session,{action:"create",name:"Synthetic QA"});
  expectStatus(created,200,"team created");
  const {id:team}=await created.json();
  const different=await call(cem.session,{action:"create",name:"Other QA"});
  expectStatus(different,200,"second team created");
  const invite=await call(alice.session,{action:"invite",workspace_id:team,email:emails[1],role:"member"});
  expectStatus(invite,201,"invitation created");
  const {token}=await invite.json();
  const mismatch=await call(cem.session,{action:"accept",token});
  assert.ok(!mismatch.ok(),"invite is email-bound");
  expectStatus(await call(bob.session,{action:"accept",token}),200,"invite accepted");
  assert.ok(!(await call(bob.session,{action:"accept",token})).ok(),"invite is single-use");

  const posted=await alice.session.post("/api/records",{data:{workspace_id:team,title:"Synthetic shared note",kind:"note"}});
  expectStatus(posted,201,"shared record created");
  const {id:record}=await posted.json();
  const listed=await bob.session.get("/api/records?workspace="+team);
  expectStatus(listed,200,"member can read team records");
  assert.ok((await listed.json()).records.some(r=>r.id===record));
  expectStatus(await bob.session.get("/api/records?workspace="+alice.own.id),404,"owner private space is isolated");
  expectStatus(await cem.session.get("/api/records?workspace="+team),404,"different team is isolated");

  const file=await alice.session.post("/api/documents",{multipart:{workspace:team,record,file:{
    name:"synthetic.txt",mimeType:"text/plain",buffer:Buffer.from("WOG synthetic test"),
  }}});
  expectStatus(file,201,"private object uploaded");
  const {name} = await file.json();
  const query = new URLSearchParams({workspace:team,record,file:name}).toString();
  const authorized=await bob.session.get("/api/documents?"+query);
  expectStatus(authorized,200,"member can read team file");
  assert.equal(await authorized.text(),"WOG synthetic test");
  expectStatus(await cem.session.get("/api/documents?"+query),404,"different team cannot read file");
  expectStatus(await call(alice.session,{action:"revoke",workspace_id:team,user_id:bob.user.id}),200,"member revoked");
  expectStatus(await bob.session.get("/api/records?workspace="+team),404,"old session loses records");
  expectStatus(await bob.session.get("/api/documents?"+query),404,"old session loses files");
  expectStatus(await alice.session.delete("/api/documents",{data:{workspace:team,record,file:name}}),200,"synthetic file removed");

  const configured=await alice.session.post("/api/provider",{data:{provider:"openai",model:"gpt-4.1-mini",
    api_key:"synthetic-never-sent-"+randomUUID(),monthly_limit:2}});
  expectStatus(configured,200,"BYOK encrypted and saved");
  const providers=await alice.session.get("/api/provider");
  assert.ok(!(await providers.text()).includes("synthetic-never-sent"),"key never returned");
  const otherProviders=await bob.session.get("/api/provider");
  assert.deepEqual((await otherProviders.json()).connections,[],"provider keys are isolated");

  console.log("WOG local HTTP smoke passed: Auth OTP, invite-only, multi-team, revocation, private Storage, BYOK isolation.");
} finally {
  await Promise.all(sessions.map(session=>session.dispose()));
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  app.kill("SIGTERM");
}
