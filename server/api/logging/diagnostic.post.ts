import { defineEventHandler, getHeader, readRawBody, setResponseHeader, createError } from 'h3'
import { submitLoggingHttp } from '../../utils/logging'

// The producer API is server-to-server only, independently enabled and authenticated.
export default defineEventHandler(async event=>{
  setResponseHeader(event,'Cache-Control','no-store, private')
  setResponseHeader(event,'X-Content-Type-Options','nosniff')
  if(useRuntimeConfig(event).logging?.producerApi!==true)throw createError({statusCode:404})
  if(getHeader(event,'origin')||getHeader(event,'sec-fetch-site')||
     !getHeader(event,'content-type')?.match(/^application\/json(?:;|$)/i)||
     getHeader(event,'x-logging-request')!=='1')throw createError({statusCode:403})
  const size=Number(getHeader(event,'content-length'))
  if(!Number.isSafeInteger(size)||size<1||size>32768||getHeader(event,'transfer-encoding'))throw createError({statusCode:413})
  const raw=await readRawBody(event)
  if(!raw||new TextEncoder().encode(raw).length>32768)throw createError({statusCode:413})
  let input:unknown
  try{input=JSON.parse(raw)}catch{throw createError({statusCode:400})}
  const result=await submitLoggingHttp(useNitroApp(),event,input)
  if(result.statusCode!==200)throw createError({statusCode:result.statusCode})
  return result.receipt
})
