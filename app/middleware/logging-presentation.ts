export default defineNuxtRouteMiddleware(async()=>{
  if(!useRuntimeConfig().public.loggingPresentation)return abortNavigation(createError({statusCode:404}))
  // The server middleware protects direct navigation. Recheck on SPA navigation and SSR.
  try{
    await useRequestFetch()('/api/logging/access',{headers:{'x-logging-request':'1'}})
  }catch(error){
    const code=(error as {statusCode?:number})?.statusCode
    return abortNavigation(createError({statusCode:code===401?401:code===404?404:403}))
  }
})
