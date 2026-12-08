export default defineNuxtRouteMiddleware(async () => {
  const config = useRuntimeConfig()
  if (!config.public.loggingPresentation) return abortNavigation(createError({ statusCode: 404 }))
  // Hosts may retain explicit static defaults (e.g. isolated acceptance fixtures).
  const scope = useState<{ tenantId: string; source: string; autoLoad: boolean } | null>('logging-presentation-scope', () => null)
  scope.value = null
  const signIn = config.public.loggingSignIn
  if (!signIn || import.meta.server) return
  try {
    const context = await $fetch<{ status: string; tenantId: string; sources: string[] }>('/api/logging/operation', {
      method: 'POST', headers: { 'x-logging-request': '1' }, body: { operation: 'context' },
    })
    if (context.status !== 'completed' || !context.sources.length) return abortNavigation(createError({ statusCode: 403 }))
    const preferred = config.public.loggingQueryDefaults.source
    const source = context.sources.includes(preferred) ? preferred : context.sources.length === 1 ? context.sources[0]! : ''
    scope.value = { tenantId: context.tenantId, source, autoLoad: !!source }
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 401) return navigateTo(signIn)
    return abortNavigation(createError({ statusCode: status === 403 ? 403 : 503 }))
  }
})
