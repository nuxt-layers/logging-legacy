import type { Rule } from '../contracts/types.ts'
export type SourceCatalogue = {source:string;definitions:readonly {code:string}[]}
export declare function rulesForCatalogue(catalogue:SourceCatalogue,purpose?:string):Rule[]
