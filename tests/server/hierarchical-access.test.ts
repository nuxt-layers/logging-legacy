import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLogging, type Caller, type Producer } from '../../server/index.ts'
const stamp='2026-12-08T10:00:00Z'
const principal=(tenantId:string,subjectId:string):Producer=>({tenantId,subjectId,assurance:{verified:true},source:'worker'})
const parent=principal('parent','parent-reader'),child=principal('child','child-reader'),sibling=principal('sibling','sibling-reader'),denied=principal('parent','no-role')
const q=(tenantId:string)=>({tenantId,source:'worker',from:stamp,to:stamp,limit:10})
test('explicit descendant read delegation, role decisions and fail-closed presentation',async()=>{
  let granted=true
  const readers=new Set(['parent-reader','child-reader','sibling-reader'])
  const service=createLogging<Producer|null>({
    fixtureMode:true,resolveCaller:async e=>e,resolveProducer:async e=>e,
    decide:async(c,action,r)=>({allowed:action==='logging.submit'?c.tenantId===r.tenantId:!!c.subjectId&&readers.has(c.subjectId)&&(c.tenantId===r.tenantId||(c.subjectId==='parent-reader'&&r.tenantId==='child'))&&['logging.presentation.read','logging.read','logging.health.read','logging.delivery.read','logging.policy.read'].includes(action),reason:'fixture-role'}),
    decideDelegatedRead:async(c,_action,r)=>({allowed:granted&&c.tenantId==='parent'&&c.subjectId==='parent-reader'&&r.tenantId==='child',reason:'fixture-delegation'}),
    now:()=>({instant:stamp,quality:'verified'}),localSink:{write:async()=> 'delivered'},
    rules:[{source:'worker',code:'worker.ok',purpose:'test',attributes:[]}],policyRevision:'v1',retentionMs:60000
  })
  for(const p of [parent,child,sibling])assert.equal((await service.submit(p,{version:1,code:'worker.ok',severity:'info',occurrenceTime:stamp})).status,'accepted')
  assert.equal(await service.presentationAccess(null),'unauthenticated')
  assert.equal(await service.presentationAccess(denied),'denied')
  assert.equal(await service.presentationAccess(parent),'allowed')
  const found=await service.readDiagnostics(parent,q('child'))
  assert.equal(found.status,'completed')
  assert.equal(found.records.length,1)
  assert.equal(found.records[0]?.tenantId,'child')
  assert.equal((await service.readDiagnostics(child,q('parent'))).status,'rejected')
  assert.equal((await service.readDiagnostics(child,q('sibling'))).status,'rejected')
  assert.equal((await service.readDiagnostics(parent,q('sibling'))).status,'rejected')
  assert.equal((await service.readDiagnostics(denied,q('parent'))).status,'rejected')
  assert.equal((await service.readDiagnostics(null,q('child'))).status,'rejected')
  assert.equal((await service.readSources(parent,{tenantId:'child'})).status,'completed')
  assert.equal((await service.readPipelineHealth(parent,q('child'))).status,'completed')
  assert.equal((await service.eraseDiagnostic(parent,{tenantId:'child',source:'worker',id:found.records[0]!.id},'request-1')).status,'rejected')
  granted=false
  assert.equal((await service.readDiagnostics(parent,q('child'))).status,'rejected')
  assert.equal((await service.readSources(parent,{tenantId:'child'})).status,'rejected')
  await service.shutdown()
})
test('ordinary permission is insufficient when the delegated grant is absent',async()=>{
  const service=createLogging<Caller>({
    fixtureMode:true,resolveCaller:async e=>e,resolveProducer:async()=>null,decide:async()=>({allowed:true,reason:'fixture'}),
    now:()=>({instant:stamp,quality:'verified'}),localSink:{write:async()=> 'delivered'},rules:[],policyRevision:'v1',retentionMs:60000
  })
  assert.equal((await service.readDiagnostics(parent,q('child'))).status,'rejected')
  await service.shutdown()
})
