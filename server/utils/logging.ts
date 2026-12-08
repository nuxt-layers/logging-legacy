import type { H3Event } from 'h3'
import { createLogging, type Options } from '../../dist/index.js'
import { postgresLoggingOptions, type LoggingPool, type PostgresLoggingOptions } from '../logging/adapters/postgres.mjs'

type Service = ReturnType<typeof createLogging<H3Event>>
type HttpState = { resolveCaller: Options<H3Event>['resolveCaller']; minute: number; total: number; callers: Map<string, number> }
const instances = new WeakMap<object, Service>()
const httpStates = new WeakMap<object, HttpState>()

/** Compose once per Nitro application. Never expose these registries to client code. */
export function provideLogging(app: object, options: Options<H3Event>): Service {
  if (instances.has(app)) throw new Error('LOG_ALREADY_COMPOSED')
  const service = createLogging(options)
  instances.set(app, service)
  httpStates.set(app, { resolveCaller: options.resolveCaller, minute: -1, total: 0, callers: new Map() })
  return service
}

/** Logging owns its adapter and read-back sink; the host owns the supplied pool. */
export async function providePostgresLogging(
  app: object,
  pool: LoggingPool,
  options: PostgresLoggingOptions<H3Event>,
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
}

/** Nitro lifecycle mechanics stay in Logging. The host optionally transfers responsibility
 * for releasing its dedicated pool via an explicit callback; shared pools stay host-owned. */
export async function composePostgresLogging(
  app: { hooks: { hook(name: 'close', callback: () => Promise<void>): unknown } },
  pool: LoggingPool,
  options: PostgresLoggingOptions<H3Event>,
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
