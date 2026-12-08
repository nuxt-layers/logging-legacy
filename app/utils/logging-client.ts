import type { createLogging, DiagnosticQuery, LifecycleTarget, PolicyChange, ProviderLifecycleRequest, DeliveryRecoveryRequest } from '../../dist/index.js'

type Service = ReturnType<typeof createLogging<unknown>>
type Scope = { tenantId: string; source: string }
type Reply<K extends keyof Service> = Service[K] extends (...args: never[])=>infer R ? Awaited<R> : never
export type LoggingRequest =
  | { operation: 'context' }
  | { operation: 'sources'; input: { tenantId: string } }
  | { operation: 'records'|'delivery'|'health'; input: DiagnosticQuery }
  | { operation: 'policy'; input: Scope }
  | { operation: 'export'; input: DiagnosticQuery; requestId: string }
  | { operation: 'erase'|'restrict'; input: LifecycleTarget; requestId: string }
  | { operation: 'provider'; input: Pick<ProviderLifecycleRequest,'action'|'target'|'destination'|'requestId'> }
  | { operation: 'delivery.retry'|'delivery.reconcile'; input: DeliveryRecoveryRequest }
  | { operation: 'policy.change'; input: PolicyChange }
type Responses = {
  context: { status: 'completed'; tenantId: string; sources: string[] }
  sources: Reply<'readSources'>
  records: Reply<'readDiagnostics'>
  delivery: Reply<'readDeliveryState'>
  health: Reply<'readPipelineHealth'>
  policy: Reply<'readEffectivePolicy'>
  export: Reply<'exportDiagnostics'>
  erase: Reply<'eraseDiagnostic'>
  restrict: Reply<'restrictDiagnostic'>
  provider: Reply<'runProviderLifecycle'>
  'delivery.retry': Reply<'recoverDelivery'>
  'delivery.reconcile': Reply<'recoverDelivery'>
  'policy.change': Reply<'changePolicy'>
}

/** Public Nuxt client. Transport and request marker belong to Logging, not the host or screen. */
export function useLoggingClient() {
  return {
    request<R extends LoggingRequest>(request:R, signal?:AbortSignal):Promise<Responses[R['operation']]> {
      return $fetch<Responses[R['operation']]>('/api/logging/operation',{
        method:'POST',headers:{'x-logging-request':'1'},body:request,signal,
      })
    }
  }
}
