import { createError, getHeader, getQuery, getRouterParam, readRawBody, setResponseHeader, setResponseStatus } from 'h3'
import type { H3Event } from 'h3'
import type { Diagnostic, DiagnosticQuery, PolicyChange, DeliveryRecoveryRequest, ProviderLifecycleRequest, RetentionRequest } from '../index'
import { getLogging } from './logging'
import { plain, fields, token } from '../../shared/schemas/diagnostic'

const limitBytes=32768
type Operation='retention'|'operation'|'access'|'sources'|'records'|'detail'|'summary'|'health'|'sinks'|'delivery'|'policy'|'submit'|'retry'|'reconcile'|'policy.change'|'export'|'restrict'|'erase'|'provider'
function refuse(statusCode:number):never {throw createError({statusCode})}
function scopedHeaders(event:H3Event){
  setResponseHeader(event,'Cache-Control','private, no-store')
  setResponseHeader(event,'Referrer-Policy','no-referrer')
  setResponseHeader(event,'X-Content-Type-Options','nosniff')
  setResponseHeader(event,'X-Frame-Options','DENY')
}
function query(event:H3Event,allowed:readonly string[]){
  const q=getQuery(event)
  if(!plain(q)||!fields(q,allowed)||Object.values(q).some(v=>typeof v!=='string'))refuse(400)
  return q as Record<string,string>
}
function scope(event:H3Event){
  const q=query(event,['tenantId','source'])
  if(!token(q.tenantId)||!token(q.source))refuse(400)
  return {tenantId:q.tenantId,source:q.source}
}
function diagnosticQuery(event:H3Event,detail=false):DiagnosticQuery{
  const q=query(event,['tenantId','source','from','to','limit','offset','severity','code','correlation','id'])
  if(!token(q.tenantId)||!token(q.source)||!q.from||!q.to||!/^\d+$/.test(q.limit??'')||(q.offset!==undefined&&!/^\d+$/.test(q.offset)))refuse(400)
  const id=detail?getRouterParam(event,'id'):q.id
  if(detail&&(!token(id)||q.id!==undefined&&q.id!==id))refuse(400)
  return {tenantId:q.tenantId,source:q.source,from:q.from,to:q.to,limit:detail?1:Number(q.limit),offset:detail?0:Number(q.offset??0),...(q.severity?{severity:q.severity as DiagnosticQuery['severity']}:{}),...(q.code?{code:q.code}:{}),...(q.correlation?{correlation:q.correlation}:{}),...(id?{id}:{})}
}
async function body(event:H3Event){
  if(!getHeader(event,'content-type')?.match(/^application\/json(?:;|$)/i)||getHeader(event,'content-encoding'))refuse(415)
  const size=Number(getHeader(event,'content-length'))
  if(!Number.isSafeInteger(size)||size<1||size>limitBytes||getHeader(event,'transfer-encoding'))refuse(413)
  const raw=await readRawBody(event)
  if(!raw||new TextEncoder().encode(raw).length!==size)refuse(400)
  let value:unknown
  try{value=JSON.parse(raw)}catch{refuse(400)}
  if(!plain(value))refuse(400)
  return value
}
function result(event:H3Event,value:{status:string}){
  if(value.status==='rejected')setResponseStatus(event,403)
  else if(value.status==='throttled')setResponseStatus(event,429)
  else if(value.status==='unavailable')setResponseStatus(event,503)
  else if(value.status==='blocked')setResponseStatus(event,409)
  else if(value.status==='conflict')setResponseStatus(event,409)
  else if(value.status==='accepted')setResponseStatus(event,202)
  return value
}
/** All resource routes invoke the same headless service. No private stores or policy rules here. */
export async function loggingHttp(event:H3Event,operation:Operation){
  scopedHeaders(event)
  const config=useRuntimeConfig(event).logging
  if(!config?.api&&!config?.presentation)refuse(404)
  const origin=getHeader(event,'origin'),fetchSite=getHeader(event,'sec-fetch-site'),cookie=getHeader(event,'cookie')
  if(getHeader(event,'x-logging-request')!=='1'||(origin&&origin!==config.origin)||(fetchSite&&fetchSite!=='same-origin'&&fetchSite!=='none'))refuse(403)
  const service=getLogging(useNitroApp())
  if(!service)refuse(503)
  if(operation==='access'){
    if(!config.presentation)refuse(404)
    const access=await service.presentationAccess(event)
    if(access!=='allowed')refuse(access==='unauthenticated'?401:403)
    return {status:'allowed'}
  }
  if(operation==='submit'){
    // Native remote intake must be explicitly enabled and authenticated as a trusted producer.
    // Never permit a browser or cookie session to assert a producer identity.
    if(!config.remoteIntake)refuse(404)
    if(origin||fetchSite||cookie)refuse(403)
    return result(event,await service.submit(event,await body(event) as unknown as Diagnostic))
  }
  if(!await service.hasAuthenticatedCaller(event))refuse(401)
  switch(operation){
    case 'sources': {
      const q=query(event,['tenantId'])
      if(!token(q.tenantId))refuse(400)
      return result(event,await service.readSources(event,{tenantId:q.tenantId}))
    }
    case 'records':case 'detail':return result(event,await service.readDiagnostics(event,diagnosticQuery(event,operation==='detail')))
    case 'delivery':return result(event,await service.readDeliveryState(event,diagnosticQuery(event)))
    case 'summary':case 'health':case 'sinks':return result(event,await service.readPipelineHealth(event,diagnosticQuery(event)))
    case 'policy':return result(event,await service.readEffectivePolicy(event,scope(event)))
    case 'operation': {
      const target=scope(event),requestId=getRouterParam(event,'id')
      if(!token(requestId))refuse(400)
      return result(event,await service.readOperation(event,{...target,requestId}))
    }
  }
  if((cookie||fetchSite)&&(!config.origin||origin!==config.origin))refuse(403)
  const input=await body(event)
  switch(operation){
    case 'retention':return result(event,await service.runRetention(event,input as unknown as RetentionRequest))
    case 'policy.change':return result(event,await service.changePolicy(event,input as unknown as PolicyChange))
    case 'retry':case 'reconcile':
      if(!fields(input,['target','destination','requestId']))refuse(400)
      return result(event,await service.recoverDelivery(event,{...input,mode:operation} as unknown as DeliveryRecoveryRequest))
    case 'export': {
      if(!fields(input,['query','requestId'])||!token(input.requestId))refuse(400)
      return result(event,await service.exportDiagnostics(event,input.query as DiagnosticQuery,input.requestId))
    }
    case 'restrict':case 'erase': {
      if(!fields(input,['tenantId','source','requestId'])||!token(input.tenantId)||!token(input.source)||!token(input.requestId))refuse(400)
      const id=getRouterParam(event,'id')
      if(!token(id))refuse(400)
      const target={tenantId:input.tenantId,source:input.source,id}
      return result(event,await (operation==='restrict'?service.restrictDiagnostic(event,target,input.requestId):service.eraseDiagnostic(event,target,input.requestId)))
    }
    case 'provider':return result(event,await service.runProviderLifecycle(event,input as unknown as Pick<ProviderLifecycleRequest,'action'|'target'|'destination'|'requestId'>))
    default:return refuse(404)
  }
}
