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
