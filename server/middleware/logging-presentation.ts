import { createError, defineEventHandler, getRequestURL, setResponseHeader } from 'h3'
import { getLogging } from '../utils/logging'
export default defineEventHandler(async event=>{
  const path=getRequestURL(event).pathname
  let decoded:string
  try{decoded=decodeURIComponent(path)}catch{return}
  if(decoded!=='/logging'&&!decoded.startsWith('/logging/'))return
  setResponseHeader(event,'Cache-Control','private, no-store')
  setResponseHeader(event,'Referrer-Policy','no-referrer')
  if(!useRuntimeConfig(event).logging?.presentation)throw createError({statusCode:404})
  const service=getLogging(useNitroApp())
  if(!service)throw createError({statusCode:503})
  const access=await service.presentationAccess(event)
  if(access!=='allowed')throw createError({statusCode:access==='unauthenticated'?401:403})
})
