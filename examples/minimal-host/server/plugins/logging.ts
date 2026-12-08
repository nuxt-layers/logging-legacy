import { composeLogging } from '@nuxt-layers/logging/nuxt/server'
import type { NuxtLoggingComposition } from '@nuxt-layers/logging/nuxt/server'
// The independent logging-test repository executes real PostgreSQL and Nuxt acceptance.
// This illustrates the same single public composition with explicitly supplied host providers.
export function composeHost(app:Parameters<typeof composeLogging>[0], providers:Pick<NuxtLoggingComposition,'pool'|'release'|'resolveCaller'|'decide'|'resolveProducer'|'now'>) {
  return composeLogging(app,{...providers,
    rules:[{source:'example',code:'example.failed',purpose:'technical-diagnostics',attributes:[]}],
    policyRevision:'example-v1',retentionMs:86400000})
}
