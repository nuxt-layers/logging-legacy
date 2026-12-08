import { composeLogging, type LoggingPool } from '@nuxt-layers/logging/postgres'
import type { Caller, AccessResource, Producer } from '@nuxt-layers/logging'
export function compose<E>(pool:LoggingPool,resolveCaller:(event:E)=>Promise<Caller|null>,
  decide:(caller:Caller,action:string,resource:AccessResource)=>Promise<{allowed:boolean;reason:string}>,
  resolveProducer:(event:E)=>Promise<Producer|null>) {
  return composeLogging({pool,resolveCaller,decide,resolveProducer,
    rules:[{source:'example',code:'example.failed',purpose:'technical-diagnostics',attributes:[]}],
    policyRevision:'example-v1',retentionMs:86400000})
}
