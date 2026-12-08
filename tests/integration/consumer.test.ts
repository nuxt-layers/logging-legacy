import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLogging } from '@nuxt-layers/logging'
test('public package composes without Nuxt and fails closed', async () => {
  const options = {
    resolveCaller: async () => null, resolveProducer: async () => null,
    decide: async () => ({allowed:false,reason:'denied'}),
    now: () => ({instant:'2026-11-26T00:00:00Z',quality:'unknown'}),
    localSink: {write: async () => 'refused'}, rules: [],
    policyRevision:'v1', retentionMs:1000,
  } as const
  assert.throws(()=>createLogging(options), /LOG_STORE_REQUIRED/)
  const service = createLogging({...options,fixtureMode:true})
  assert.equal((await service.submit(null,{version:1,code:'test',severity:'info',occurrenceTime:'2026-11-26T00:00:00Z'})).status,'rejected')
})

test('normalised intake shares authorisation, allowlists and sanitised record delivery', async () => {
  const seen: unknown[] = []
  const instant = '2026-11-26T00:00:00Z'
  const service = createLogging<string>({
    fixtureMode: true,
    resolveCaller: async () => ({ tenantId: 'tenant-a', subjectId: 'operator', assurance: null }),
    resolveProducer: async event => event === 'trusted' ? { tenantId: 'tenant-a', source: 'source-a', subjectId: null, assurance: null } : null,
    decide: async () => ({ allowed: true, reason: 'fixture' }),
    now: () => ({ instant, quality: 'unknown' }),
    localSink: { write: async record => { seen.push(record); return 'delivered' } },
    rules: [{ source: 'source-a', code: 'source.failure', attributes: [], purpose: 'diagnostics' }],
    policyRevision: 'logging-policy-1', retentionMs: 1000,
  })
  const projection = {
    schemaVersion: 1, source: 'source-a', revision: 'catalogue-1',
    code: 'source.failure', category: 'internal', messageKey: 'source.failure',
    retry: 'conditional', outcome: 'uncertain', severity: 'warning',
    correlation: 'opaque-1', cause: 'not-persisted',
  }
  assert.equal((await service.submitNormalised('untrusted', projection, instant)).code, 'LOG_DENIED')
  for (const input of [
    { ...projection, source: 'source-b' },
    { ...projection, schemaVersion: 2 },
    { ...projection, revision: undefined },
    { ...projection, severity: undefined },
    { ...projection, raw: 'private' },
    { ...projection, get correlation() { throw Error('must not inspect') } },
    { public: projection, diagnostic: projection },
  ]) assert.equal((await service.submitNormalised('trusted', input, instant)).code, 'LOG_INVALID')
  assert.equal((await service.submitNormalised('trusted', { ...projection, code: 'source.other' }, instant)).code, 'LOG_RULE')
  assert.equal((await service.submitNormalised('trusted', projection, 'invalid')).code, 'LOG_INVALID')
  assert.equal(seen.length, 0)
  for (const [severity, mapped] of [['info', 'info'], ['warning', 'warn'], ['error', 'error'], ['critical', 'fatal']]) {
    const receipt = await service.submitNormalised('trusted', { ...projection, severity }, instant)
    assert.equal(receipt.status, 'accepted')
    const result = await service.readDiagnostics('trusted', { tenantId: 'tenant-a', source: 'source-a', from: instant, to: instant, limit: 10, id: receipt.id })
    assert.equal(result.status, 'completed')
    const row = result.records[0]
    assert.ok(row)
    assert.equal(row.severity, mapped)
    assert.equal(row.code, projection.code)
    assert.equal(row.source, 'source-a')
    assert.equal(row.correlation, 'opaque-1')
    assert.equal(row.policyRevision, 'logging-policy-1')
    assert.equal(row.category, 'technical')
    for (const key of ['revision', 'messageKey', 'retry', 'outcome', 'cause', 'raw']) assert.equal(Object.hasOwn(row, key), false)
  }
  assert.equal(seen.length, 4)
  service.close()
  assert.equal((await service.submitNormalised('trusted', projection, instant)).status, 'unavailable')
})


test('source-bound request and worker ports preserve trusted scope, policy and failure semantics', async () => {
  const instant = '2026-11-26T00:00:00Z'
  const service = createLogging<null>({
    fixtureMode: true,
    resolveCaller: async () => ({ tenantId: 'tenant-a', subjectId: 'operator', assurance: null }),
    resolveProducer: async () => null,
    decide: async (caller, action, resource) => ({ allowed: caller.tenantId === 'tenant-a' && resource.tenantId === caller.tenantId && (action === 'logging.read' || caller.subjectId === 'worker'), reason: 'fixture' }),
    now: () => ({ instant, quality: 'unknown' }),
    localSink: { write: async () => 'delivered' },
    rules: ['source-a','source-b'].map(source => ({ source, code: 'operation.failed', attributes: ['attempt'], purpose: 'diagnostics' })),
    policyRevision: 'v1', retentionMs: 1000,
  })
  const trusted = Object.freeze({ job: 'trusted' })
  const port = service.bindProducer('source-a', async (context: object) => context === trusted ? { tenantId: 'tenant-a', source: 'source-a', subjectId: 'worker', assurance: null } : null)
  const input = { version: 1, code: 'operation.failed', severity: 'error', occurrenceTime: instant, attributes: { attempt: 1 } } as const
  assert.deepEqual(Object.keys(port).sort(), ['submit','submitNormalised'])
  assert.ok(Object.isFrozen(port))
  assert.throws(() => service.bindProducer('unknown', async () => null), /LOG_INVALID_CONFIG/)
  assert.equal((await port.submit({ job: 'trusted' }, input)).code, 'LOG_DENIED')
  assert.equal((await service.bindProducer('source-a', async () => ({ tenantId: 'tenant-a', source: 'source-b', subjectId: 'worker', assurance: null })).submit(null,input)).code,'LOG_DENIED')
  assert.equal((await service.bindProducer('source-a', async () => ({ tenantId: 'tenant-b', source: 'source-a', subjectId: 'worker', assurance: null })).submit(null,input)).code,'LOG_DENIED')
  assert.equal((await port.submit(trusted,{ ...input, attributes: { attempt: 1, private: 2 } })).code,'LOG_INVALID')
  assert.equal((await service.bindProducer('source-a',async () => { throw Error('private provider detail') }).submit(null,input)).code,'LOG_PROVIDER')
  const receipt = await port.submit(trusted,input)
  assert.equal(receipt.status,'accepted')
  const projection = { schemaVersion: 1, source: 'source-a', revision:'v1', code:'operation.failed', severity:'error', correlation:'job-1' }
  assert.equal((await port.submitNormalised(trusted,{...projection,source:'source-b'},instant)).code,'LOG_INVALID')
  assert.equal((await port.submitNormalised(trusted,projection,instant)).status,'accepted')
  const rows = await service.readDiagnostics(null,{tenantId:'tenant-a',source:'source-a',from:instant,to:instant,limit:10})
  assert.equal(rows.status,'completed')
  assert.equal(rows.records.length,2)
  assert.ok(rows.records.every(record => record.source === 'source-a' && record.tenantId === 'tenant-a'))
  service.close()
  assert.equal((await port.submit(trusted,input)).status,'unavailable')
})
