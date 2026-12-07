import type { H3Event } from 'h3'
import { createLogging, type Options } from '../../dist/index.js'
import { createPostgresDiagnosticStore, type LoggingPool } from '../logging/adapters/postgres.mjs'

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
  options: Omit<Options<H3Event>, 'diagnosticStore' | 'lifecycleJournal' | 'fixtureMode' | 'localSink'> & { localSink?: Options<H3Event>['localSink'] },
): Promise<Service> {
  if (instances.has(app)) throw new Error('LOG_ALREADY_COMPOSED')
  const store = await createPostgresDiagnosticStore(pool)
  return provideLogging(app, {
    ...options,
    diagnosticStore: store,
    localSink: options.localSink ?? { async write(record) {
      const persisted = await store.retentionRecord({ tenantId: record.tenantId, source: record.source, id: record.id })
      return persisted?.id === record.id ? 'delivered' : 'refused'
    } },
  })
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
