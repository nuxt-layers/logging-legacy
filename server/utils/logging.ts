import type { H3Event } from 'h3'
import { createLogging, type Options, type Producer, type Diagnostic, type Receipt } from '../../dist/index.js'
import { postgresLoggingOptions, type LoggingPool, type PostgresLoggingOptions } from '../logging/adapters/postgres.mjs'

type Service = ReturnType<typeof createLogging<H3Event>>
export type HttpProducerBinding = { resolveHttpProducer?: (event:H3Event)=>Promise<Producer|null> }
export type NuxtLoggingOptions = Options<H3Event> & HttpProducerBinding
export type NuxtPostgresLoggingOptions = PostgresLoggingOptions<H3Event> & HttpProducerBinding
type HttpState = { resolveCaller: Options<H3Event>['resolveCaller']; minute: number; total: number; callers: Map<string, number> }
const instances = new WeakMap<object, Service>()
const httpStates = new WeakMap<object, HttpState>()
const producerStates = new WeakMap<object,{resolve:(event:H3Event)=>Promise<Producer|null>;minute:number;total:number;active:number}>()

/** Compose once per Nitro application. Never expose these registries to client code. */
export function provideLogging(app: object, options: NuxtLoggingOptions): Service {
  if (instances.has(app)) throw new Error('LOG_ALREADY_COMPOSED')
  const service = createLogging(options)
  instances.set(app, service)
  httpStates.set(app, { resolveCaller: options.resolveCaller, minute: -1, total: 0, callers: new Map() })
  if(options.resolveHttpProducer)producerStates.set(app,{resolve:options.resolveHttpProducer,minute:-1,total:0,active:0})
  return service
}

/** Logging owns its adapter and read-back sink; the host owns the supplied pool. */
export async function providePostgresLogging(
  app: object,
  pool: LoggingPool,
  options: NuxtPostgresLoggingOptions,
): Promise<Service> {
  if (instances.has(app)) throw new Error('LOG_ALREADY_COMPOSED')
  return provideLogging(app, await postgresLoggingOptions(pool, options))
}

/** Adapter-level authentication and bounded local rate guard. Resource decisions remain independent in the service. */
export async function admitLoggingHttp(app: object, event: H3Event): Promise<200 | 401 | 429 | 503> {
  const state = httpStates.get(app)
  if (!state) return 503
  const minute = Math.floor(Date.now() / 60000)
  if (minute !== state.minute) { state.minute = minute; state.total = 0; state.callers.clear() }
  if (++state.total > 600) return 429
  try {
    const caller = await state.resolveCaller(event)
    if (!caller || typeof caller.tenantId !== 'string' || !caller.tenantId ||
        !(caller.subjectId === null || typeof caller.subjectId === 'string')) return 401
    const key = JSON.stringify([caller.tenantId, caller.subjectId])
    const count = (state.callers.get(key) ?? 0) + 1
    state.callers.set(key, count)
    return count > 120 ? 429 : 200
  } catch { return 401 }
}

export function getLogging(app: object): Service | undefined {
  return instances.get(app)
}
export function closeLogging(app: object): void {
  instances.get(app)?.close()
  instances.delete(app)
  httpStates.delete(app)
  producerStates.delete(app)
}

/** Nitro lifecycle mechanics stay in Logging. The host optionally transfers responsibility
 * for releasing its dedicated pool via an explicit callback; shared pools stay host-owned. */
export async function composePostgresLogging(
  app: { hooks: { hook(name: 'close', callback: () => Promise<void>): unknown } },
  pool: LoggingPool,
  options: NuxtPostgresLoggingOptions,
  release?: () => Promise<void>,
): Promise<Service> {
  if (instances.has(app)) throw new Error('LOG_ALREADY_COMPOSED')
  let service: Service | undefined
  try {
    service = await providePostgresLogging(app, pool, options)
    const composed = service
    app.hooks.hook('close', async () => {
      try { await composed.shutdown() }
      finally { closeLogging(app); await release?.() }
    })
    return composed
  } catch (error) {
    if (service) { await service.shutdown(); closeLogging(app) }
    await release?.()
    throw error
  }
}

/** Resolve the authenticated caller's default presentation scope; never accept a client tenant. */
export async function readLoggingPresentationScope(app: object, event: H3Event) {
  const state = httpStates.get(app)
  const service = getLogging(app)
  if (!state || !service) return { status: 'unavailable' as const }
  try {
    const caller = await state.resolveCaller(event)
    if (!caller) return { status: 'rejected' as const }
    const result = await service.readSources(event, { tenantId: caller.tenantId })
    if (result.status !== 'completed') return { status: result.status }
    if (!result.sources.length) return { status: 'rejected' as const }
    return { status: 'completed' as const, tenantId: caller.tenantId, sources: result.sources }
  } catch { return { status: 'unavailable' as const } }
}

/** Separate, opt-in server producer transport; browser caller credentials confer no producer authority. */
export async function submitLoggingHttp(app:object,event:H3Event,input:unknown):Promise<{statusCode:200|401|429|503;receipt?:Receipt}> {
  const state=producerStates.get(app),service=getLogging(app)
  if(!state||!service)return {statusCode:503}
  const minute=Math.floor(Date.now()/60000)
  if(minute!==state.minute){state.minute=minute;state.total=0}
  if(++state.total>600||state.active>=32)return {statusCode:429}
  state.active++
  try {
    let producer:Producer|null
    try{producer=await state.resolve(event)}catch{return {statusCode:401}}
    if(!producer)return {statusCode:401}
    // The trusted resolver, never the request body, selects source and tenant.
    let bound
    try{bound=service.bindProducer(producer.source,async()=>producer)}catch{return {statusCode:401}}
    return {statusCode:200,receipt:await bound.submit(null,input as Diagnostic)}
  }finally{state.active--}
}
