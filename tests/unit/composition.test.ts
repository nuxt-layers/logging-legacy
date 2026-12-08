import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rulesForCatalogue} from '../../server/logging/policy/catalogue.mjs'
import {createFixtureLoggingAccess} from '../../server/logging/policy/fixture.mjs'

test('approved catalogue supplies only explicit technical codes without implicit permission or attributes',()=>{
 const catalogue={source:'worker',definitions:[{code:'worker.failed'},{code:'worker.ready'}]}
 const rules=rulesForCatalogue(catalogue)
 assert.deepEqual(rules,[
  {source:'worker',code:'worker.failed',purpose:'technical-diagnostics',attributes:[]},
  {source:'worker',code:'worker.ready',purpose:'technical-diagnostics',attributes:[]},
 ])
 assert.throws(()=>rulesForCatalogue({...catalogue,definitions:[{code:'worker.failed'},{code:'worker.failed'}]}),/LOG_INVALID_RULE/)
 assert.throws(()=>rulesForCatalogue({source:'worker',definitions:[{code:'invalid code'}]}),/LOG_INVALID_RULE/)
})
test('declarative fixture access is isolated, scoped and rejects production composition',async()=>{
 const prior=process.env.NODE_ENV
 const options={mode:'isolated-test' as const,principals:[
  {key:'reader',tenantId:'a',subjectId:'reader',actions:['logging.read'],sources:['worker']},
  {key:'writer',tenantId:'a',subjectId:'writer',source:'worker',actions:['logging.submit'],sources:['worker']},
 ],resolveCallerKey:(e:string)=>e==='reader'?e:null,resolveProducerKey:(e:string)=>e==='writer'?e:null}
 try{
  process.env.NODE_ENV='production'
  assert.throws(()=>createFixtureLoggingAccess(options),/LOG_FIXTURE_FORBIDDEN/)
  process.env.NODE_ENV='test'
  const access=createFixtureLoggingAccess(options)
  const caller=await access.resolveCaller('reader'),producer=await access.resolveProducer('writer')
  assert.ok(caller&&producer)
  assert.equal(await access.resolveCaller('writer'),null)
  assert.equal(await access.resolveProducer('reader'),null)
  assert.equal((await access.decide(caller,'logging.read',{tenantId:'a',source:'worker'})).allowed,true)
  assert.equal((await access.decide(caller,'logging.submit',{tenantId:'a',source:'worker'})).allowed,false)
  assert.equal((await access.decide(caller,'logging.read',{tenantId:'b',source:'worker'})).allowed,false)
  assert.equal((await access.decide(producer,'logging.submit',{tenantId:'a',source:'other'})).allowed,false)
 }finally{if(prior===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=prior}
})
