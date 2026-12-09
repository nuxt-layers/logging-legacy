// Project only qualified, non-sensitive durable request outcomes.
export function operationProjection(fingerprint,recovery) {
  if(recovery) {
    if(!['retry','reconcile'].includes(recovery.mode)||!['pending','delivered','refused','uncertain'].includes(recovery.state))throw new Error('LOG_JOURNAL')
    return {action:'delivery.'+recovery.mode,outcome:recovery.state==='pending'?'uncertain':recovery.state}
  }
  if(!fingerprint)return null
  const value=JSON.parse(fingerprint)
  if(!Array.isArray(value))throw new Error('LOG_JOURNAL')
  const [kind]=value
  if(kind==='erase'||kind==='restrict')return {action:kind,outcome:'committed'}
  if(kind==='export')return {action:kind,outcome:'completed'}
  if(kind==='external'||kind==='external-pending'){
    const detail=value[kind==='external'?3:2]
    if(!detail||!['provider','policy'].includes(detail.kind))throw new Error('LOG_JOURNAL')
    return {action:detail.kind==='policy'?'policy.change':'provider',outcome:kind==='external'?(detail.kind==='policy'?'committed':'confirmed'):'uncertain'}
  }
  if(kind==='retention-pending')return {action:'retention.run',outcome:'uncertain'}
  if(kind==='retention'){
    const result=value[4]
    if(!result||![result.removed,result.held,result.unknown].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100)||(result.next!==null&&(typeof result.next!=='string'||result.next.length>96)))throw new Error('LOG_JOURNAL')
    return {action:'retention.run',outcome:'completed',removed:result.removed,held:result.held,unknown:result.unknown,next:result.next}
  }
  throw new Error('LOG_JOURNAL')
}
