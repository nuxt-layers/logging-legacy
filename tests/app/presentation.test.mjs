import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require=createRequire(resolve(process.env.LOGGING_TEST_HOST??process.cwd(),'package.json'))
const {chromium}=require('@playwright/test')
const base=process.env.LOGGING_TEST_URL??'http://127.0.0.1:3107'
const token=process.env.LOGGING_TEST_TOKEN
assert.ok(token,'Set LOGGING_TEST_TOKEN to the test host credential')
test('protected artefact-owned presentation and responsive navigation',async()=>{
 const browser=await chromium.launch()
 try{
  const context=await browser.newContext()
  const page=await context.newPage()
  assert.equal((await page.goto(base+'/logging')).status(),401)
  const login=await context.request.post(base+'/api/test-session',{headers:{Origin:base},data:{actor:'parent',token}})
  assert.equal(login.status(),200)
  for(const path of ['/logging','/logging/records','/logging/delivery','/logging/settings','/logging/data-management']){
   const response=await page.goto(base+path)
   assert.equal(response.status(),200,path)
   await page.locator('h1').first().waitFor({state:'visible'})
  }
  await page.setViewportSize({width:390,height:844})
  await page.goto(base+'/logging/records')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
  const denied=await browser.newContext()
  assert.equal((await denied.request.post(base+'/api/test-session',{headers:{Origin:base},data:{actor:'denied',token}})).status(),200)
  assert.equal((await (await denied.newPage()).goto(base+'/logging')).status(),403)
  await denied.close()
  await context.close()
 }finally{await browser.close()}
})
