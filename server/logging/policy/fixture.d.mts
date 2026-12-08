import type { Options } from '../contracts/types.ts'
export type FixturePrincipal = {key:string;tenantId:string;subjectId:string;source?:string;actions:readonly string[];sources:readonly string[]}
export declare function createFixtureLoggingAccess<E>(options:{
 mode:'isolated-test'
 principals:readonly FixturePrincipal[]
 resolveCallerKey:(event:E)=>string|null|Promise<string|null>
 resolveProducerKey?:(event:E)=>string|null|Promise<string|null>
}):Pick<Options<E>,'resolveCaller'|'resolveProducer'|'decide'>
