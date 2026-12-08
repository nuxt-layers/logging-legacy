import { token } from '../../../dist/policy/validation.js'

/** Declarative, isolated fixture principals, never an operational authentication or authorisation provider. */
export function createFixtureLoggingAccess(options) {
 if(options.mode!=='isolated-test'||!['development','test'].includes(process.env.NODE_ENV??''))throw new Error('LOG_FIXTURE_FORBIDDEN')
 const principals=new Map()
 const identities=new Map()
 for(const principal of options.principals) {
  const {key,tenantId,subjectId,source,actions,sources}=principal
  if(![key,tenantId,subjectId].every(token)||source!==undefined&&!token(source)||!Array.isArray(actions)||!actions.every(token)||!Array.isArray(sources)||!sources.every(token)||principals.has(key)||identities.has(JSON.stringify([tenantId,subjectId])))
   throw new Error('LOG_INVALID_CONFIG')
  const caller=Object.freeze({tenantId,subjectId,assurance:null})
  const entry={caller,producer:source===undefined?null:Object.freeze({...caller,source}),actions:new Set(actions),sources:new Set(sources)}
  principals.set(key,entry)
  identities.set(JSON.stringify([tenantId,subjectId]),entry)
 }
 const resolveCallerKey=options.resolveCallerKey
 const resolveProducerKey=options.resolveProducerKey
 return Object.freeze({
  resolveCaller:async event=>principals.get(await resolveCallerKey(event))?.caller??null,
  resolveProducer:async event=>resolveProducerKey?principals.get(await resolveProducerKey(event))?.producer??null:null,
  async decide(caller,action,resource){
   const entry=identities.get(JSON.stringify([caller.tenantId,caller.subjectId]))
   const allowed=!!entry&&resource.tenantId===caller.tenantId&&entry.actions.has(action)&&entry.sources.has(resource.source)
   return {allowed,reason:allowed?'isolated-fixture':'denied'}
  }
 })
}

/** Bounded synthetic sink with explicit outcome sequences; no real provider evidence. */
export function createFixtureSink(options){
 if(options.mode!=='isolated-test'||!['development','test'].includes(process.env.NODE_ENV??''))throw new Error('LOG_FIXTURE_FORBIDDEN')
 const capacity=options.capacity??10000
 const valid=['delivered','refused','uncertain']
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>10000||!valid.includes(options.defaultOutcome))throw new Error('LOG_INVALID_CONFIG')
 const scripts=new Map()
 for(const [severity,sequence] of Object.entries(options.outcomes??{})){
  if(!['debug','info','warn','error','fatal'].includes(severity)||!Array.isArray(sequence)||sequence.length<1||sequence.length>3||!sequence.every(outcome=>valid.includes(outcome)))throw new Error('LOG_INVALID_CONFIG')
  scripts.set(severity,[...sequence])
 }
 const attempts=new Map()
 return Object.freeze({
  async write(record,signal){
   if(signal.aborted)return 'refused'
   const script=scripts.get(record.severity)
   if(!script)return options.defaultOutcome
   const index=attempts.get(record.id)??0
   if(!attempts.has(record.id)&&attempts.size>=capacity)return 'refused'
   attempts.set(record.id,Math.min(index+1,script.length-1))
   return script[Math.min(index,script.length-1)]
  }
 })
}
