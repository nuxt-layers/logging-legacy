import test from 'node:test'
import assert from 'node:assert/strict'
const base=process.env.LOGGING_TEST_URL??'http://127.0.0.1:3107'
const token=process.env.LOGGING_TEST_TOKEN
assert.ok(token,'Set LOGGING_TEST_TOKEN to the test host credential')
async function session(actor){
 const response=await fetch(base+'/api/test-session',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({actor,token})})
 assert.equal(response.status,200)
 const cookie=response.headers.get('set-cookie')
 assert.ok(cookie)
 return cookie.split(';')[0]
}
const q=tenantId=>new URLSearchParams({tenantId,source:'authentication',from:new Date(Date.now()-86400000).toISOString(),to:new Date(Date.now()+60000).toISOString(),limit:'100'})
function get(path,cookie){return fetch(base+'/api/logging/'+path,{headers:{'x-logging-request':'1',...(cookie?{Cookie:cookie}:{})}})}
test('authentication, role and directional tenant isolation',async()=>{
 const [parent,child,sibling,denied]=await Promise.all(['parent','child','sibling','denied'].map(session))
 assert.equal((await get('access')).status,401)
 assert.equal((await get('access',denied)).status,403)
 assert.equal((await get('access',parent)).status,200)
 for(const [actor,tenant,status] of [[parent,'fixture-a',200],[parent,'fixture-b',200],[child,'fixture-b',200],[child,'fixture-a',403],[child,'fixture-c',403],[sibling,'fixture-b',403],[denied,'fixture-a',403]]){
  const response=await get('records?'+q(tenant),actor)
  assert.equal(response.status,status)
  assert.match(response.headers.get('cache-control')??'',/no-store/)
  if(status===200){const body=await response.json();assert.equal(body.status,'completed');assert.ok(body.records.length>0);assert.ok(body.records.every(x=>x.tenantId===tenant))}
 }
 for(const route of ['summary','health','sinks','delivery'])assert.equal((await get(route+'?'+q('fixture-b'),parent)).status,200)
 assert.equal((await get('records?'+q('fixture-a'))).status,401)
 assert.equal((await get('policy?tenantId=fixture-a&source=authentication',child)).status,403)
 assert.equal((await fetch(base+'/api/logging/records',{method:'POST',headers:{'x-logging-request':'1',Cookie:parent,Origin:base,'Content-Type':'application/json'},body:'{}'})).status,404)
 assert.equal((await fetch(base+'/api/logging/retention/run',{method:'POST',headers:{'x-logging-request':'1',Cookie:parent,Origin:'https://invalid.example','Content-Type':'application/json'},body:'{}'})).status,403)
})
