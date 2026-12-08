import type { DiagnosticStore, Options } from '../contracts/types.ts'
export interface LoggingPool {
 connect(): Promise<{
  query(text:string,values?:any[]):Promise<{rows:any[];rowCount:number|null}>
  release(destroy?:boolean):void
 }>
}
export declare function createPostgresDiagnosticStore(pool:LoggingPool,capacity?:number):Promise<DiagnosticStore>

import type { createLogging } from '../../../dist/index.js'
export type PostgresLoggingOptions<E> = Omit<Options<E>, 'diagnosticStore' | 'lifecycleJournal' | 'fixtureMode' | 'localSink'> & { localSink?: Options<E>['localSink'] }
export declare function migrateLogging(pool:LoggingPool):Promise<void>
export declare function postgresLoggingOptions<E>(pool:LoggingPool,options:PostgresLoggingOptions<E>):Promise<Options<E>>
export declare function createPostgresLogging<E>(pool:LoggingPool,options:PostgresLoggingOptions<E>):Promise<ReturnType<typeof createLogging<E>>>

import type { SourceCatalogue } from '../policy/catalogue.mjs'
export type LoggingComposition<E> = Omit<PostgresLoggingOptions<E>,'rules'|'resolveProducer'|'now'> & Partial<Pick<PostgresLoggingOptions<E>,'rules'|'resolveProducer'|'now'>> & {
 pool:LoggingPool
 catalogues?:readonly {catalogue:SourceCatalogue;purpose?:string}[]
}
export declare function composeLogging<E>(options:LoggingComposition<E>):Promise<ReturnType<typeof createLogging<E>>>
