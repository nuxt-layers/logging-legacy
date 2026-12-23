// The browser has no producer, store, access decision or policy implementation.
export function useLoggingApi(){
  const request=useRequestFetch()
  const headers={'x-logging-request':'1'}
  return async function call(operation:string,input:unknown,requestId?:string,signal?:AbortSignal):Promise<unknown>{
    const q=input as Record<string,string|number|boolean|undefined>
    const get=(path:string,query:Record<string,string|number|boolean|undefined>)=>request(path,{method:'GET',headers,query,signal})
    const post=(path:string,body:unknown,method:'POST'|'PUT'='POST')=>request(path,{method,headers,body:body as Record<string,unknown>,signal})
    try{
      switch(operation){
        case 'sources':return await get('/api/logging/sources',q)
        case 'records':return await get('/api/logging/records',q)
        case 'detail':return await get('/api/logging/records/'+encodeURIComponent(String(q.id)),q)
        case 'health':return await get('/api/logging/health',q)
        case 'delivery':return await get('/api/logging/delivery',q)
        case 'policy':return await get('/api/logging/policy',q)
        case 'policy.change':return await post('/api/logging/policy',input,'PUT')
        case 'export':return await post('/api/logging/exports',{query:input,requestId})
        case 'erase':case 'restrict':return await post('/api/logging/records/'+encodeURIComponent(String(q.id))+'/'+operation,{tenantId:q.tenantId,source:q.source,requestId})
        case 'delivery.retry':case 'delivery.reconcile':{
          const {mode:_,...body}=input as Record<string,unknown>
          return await post('/api/logging/delivery/'+(operation==='delivery.retry'?'retry':'reconcile'),body)
        }
        case 'operation':return await get('/api/logging/operations/'+encodeURIComponent(String(q.requestId)),{tenantId:q.tenantId,source:q.source})
        case 'retention':return await post('/api/logging/retention/run',input)
        case 'provider':return await post('/api/logging/provider-lifecycle',input)
        default:throw new Error('Unsupported Logging operation')
      }
    }catch(error){
      // Service refusals are structured and safe; transport failures contain no diagnostic data.
      const data=(error as {data?:unknown})?.data
      if(data&&typeof data==='object'&&'status' in data&&['rejected','blocked','unavailable','uncertain','conflict','throttled'].includes(String(data.status)))return data
      throw error
    }
  }
}
