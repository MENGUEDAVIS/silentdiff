#!/usr/bin/env bash
# Test the locally built Lightsail image, with no external network or published ports.
set -euo pipefail
image=${1:?Expected a local image tag}
cleanup() {
  if [[ -n ${web:-} ]] && docker inspect "$web" >/dev/null 2>&1; then docker stop -t 2 "$web" >/dev/null; fi
  if [[ -n ${db:-} ]]; then docker stop -t 2 "$db" >/dev/null; fi
}
trap cleanup EXIT
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
db=$(docker run --rm --pull never -d --network none -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=silentdiff_test --tmpfs /var/lib/postgresql/data postgres:16-alpine)
for i in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1/silentdiff_test"
export SESSION_SECRET=$(openssl rand -hex 32)
export GOOGLE_OAUTH_CLIENT_SECRET=$(openssl rand -hex 32)
web=$(docker run --rm --pull never --platform linux/amd64 -d --network "container:$db" \
  -e CONTEXT_DEV_API_KEY=synthetic-disabled -e DATABASE_URL -e SESSION_SECRET -e SILENTDIFF_DEMO_MODE=false -e SILENTDIFF_STORAGE=postgresql \
  -e APP_BASE_URL=https://astra.example.invalid -e EMAIL_PROVIDER=local -e AI_PROVIDER=disabled \
  -e ENABLE_GOOGLE_OAUTH=true -e GOOGLE_OAUTH_CLIENT_SECRET \
  -e GOOGLE_OAUTH_CLIENT_ID=123-web.apps.googleusercontent.com \
  -e GOOGLE_ANDROID_CLIENT_ID=123-android.apps.googleusercontent.com "$image")
for i in {1..60}; do
  docker inspect "$web" --format "{{.State.Running}}" 2>/dev/null | grep -q true || { echo "Image stopped before health check"; exit 1; }
  if docker exec "$web" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i "$web" node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const origin="https://astra.example.invalid";
const form=(data)=>new URLSearchParams({locale:"fr", ...data});
async function check(path,status,method="GET",body,cookie="",extra={}) {
  const r=await fetch("http://127.0.0.1:3000/api/"+path,{
    redirect:"manual",method,body,headers:{origin,cookie,...extra},
  });
  console.log(method,path.split("?")[0],r.status,r.headers.get("content-type")?.split(";")[0] ?? "-");
  assert.equal(r.status,status);
  return r;
}
assert.equal((await (await check("health",200)).json()).service,"silentdiff");
for (const lang of ["fr","en"]) {
  const page=await fetch("http://127.0.0.1:3000/"+lang+"/footprint",{redirect:"manual"});
  assert.equal(page.status,200);
  const html=await page.text();
  assert(html.includes("Orange Money CM") && html.includes("whatsapp.com"));
  console.log("GET /"+lang+"/footprint",page.status,"both pilots");
}
const batch=await (await check("public/catalogue",200)).json();
assert.equal(batch.schema,1);
assert(batch.services.length>20 && batch.services.length<=batch.inventoryLimit);
assert(Buffer.byteLength(JSON.stringify(batch))<=512000);
for(const domain of ["orangemoney.orange.cm","whatsapp.com"]) {
  const docs=batch.services.find(s=>s.domain===domain)?.documents;
  assert(docs?.length && docs.every(d=>new URL(d.url).protocol==="https:"));
}
console.log("Public batch",batch.services.length,"services");
await check("public/catalogue?service=synthetic",400);
const available=await check("auth/google/mobile",200);
assert(!available.headers.has("set-cookie") && available.headers.get("cache-control")?.includes("no-store"));
assert.deepEqual(await available.json(),{available:true});
const challenge=await (await check("auth/google/mobile",200,"POST",form({phase:"start",mode:"login"}))).json();
assert(challenge.clientId==="123-web.apps.googleusercontent.com" && challenge.nonce?.length===43);
await check("auth/google/mobile",403,"POST",form({phase:"finish",mode:"login",nonce:challenge.nonce,idToken:"synthetic.invalid"}));
const google=await check("auth/google/start",303,"POST",form({mode:"login"}));
assert.equal(new URL(google.headers.get("location")).hostname,"accounts.google.com");
await check("app/profile",403);
await check("app/activity",401);
await check("app/footprint",401,"POST");
await check("app/subscriptions",401,"PATCH");
const credentials={email:"astra@example.invalid",password:randomUUID()};
const sign=async mode=>{
  const r=await check("auth/request-link",303,"POST",form({mode,...credentials}));
  assert.equal(new URL(r.headers.get("location")).pathname,"/fr/app");
  const header=r.headers.get("set-cookie");
  assert(header?.includes("HttpOnly") && header.includes("Secure"));
  return header.split(";")[0];
};
const logout=cookie=>check("auth/logout",303,"POST",form({}),cookie);
await logout(await sign("register"));
const cookie=await sign("login");
const profile=await (await check("app/profile",200,"GET",undefined,cookie)).json();
assert(profile.profile.email===credentials.email);
const list=await (await check("app/footprint",200,"POST",undefined,cookie)).json();
assert(list.binding && list.saved===null);
const json={"content-type":"application/json"};
const selection={confirmed:true,products:["whatsapp.com"],revision:null};
const saved=await (await check("app/footprint",200,"PUT",JSON.stringify(selection),cookie,
  {...json,"x-footprint-session":list.binding})).json();
assert.deepEqual(saved.saved.products,selection.products);
const feed=await (await check("app/activity?lang=fr",200,"GET",undefined,cookie)).json();
assert(feed.schema===1 && feed.changes.length===0 && feed.subscriptions.length===0);
await check("app/activity?id="+randomUUID(),404,"GET",undefined,cookie);
await check("app/activity",400,"POST","{}",cookie,json);
await check("app/subscriptions",400,"PATCH","{}",cookie,json);
await logout(cookie);
await check("app/profile",403,"GET",undefined,cookie);
console.log("Verified isolated image contracts");
JS
