import type { DiagnosticStore } from '../../shared/types/logging.ts'
export declare function createSqliteLifecycleJournal(path:string, capacity?:number):DiagnosticStore & {close():void}
