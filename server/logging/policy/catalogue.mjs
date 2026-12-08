import { token } from '../../../dist/policy/validation.js'

/** Approved producer codes become technical diagnostic admission rules, not permissions. */
export function rulesForCatalogue(catalogue,purpose='technical-diagnostics') {
 if(!catalogue||!token(catalogue.source)||!token(purpose)||!Array.isArray(catalogue.definitions)||catalogue.definitions.length<1||catalogue.definitions.length>10000)
  throw new Error('LOG_INVALID_RULE')
 const codes=new Set()
 return catalogue.definitions.map(definition=>{
  if(!definition||!token(definition.code)||codes.has(definition.code))throw new Error('LOG_INVALID_RULE')
  codes.add(definition.code)
  return {source:catalogue.source,code:definition.code,purpose,attributes:[]}
 })
}
