import { fileURLToPath } from 'node:url'

const ownPages = fileURLToPath(new URL('./app/pages/logging/', import.meta.url)).replace(/\\/g,'/')
const ownPanel = fileURLToPath(new URL('./app/components/LoggingAdminPanel.vue', import.meta.url)).replace(/\\/g,'/')

export default defineNuxtConfig({
 runtimeConfig: { logging: { presentation: false, api: 'inherit', producerApi: false, origin: '' }, public: { loggingPresentation: false, loggingRouteBase: '/logging', loggingSignIn: '', loggingQueryDefaults: { tenantId: '', source: '', autoLoad: false } } },
 modules: [function (_options, nuxt) {
  const settings=nuxt.options.runtimeConfig.public
  const enabled=settings.loggingPresentation===true
  const base=String(settings.loggingRouteBase??'/logging')
  if(enabled&&(!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(base)||base==='/api'||base.startsWith('/api/')))throw new Error('Invalid Logging presentation route base')
  nuxt.hook('pages:extend',pages=>{
   function configure(routes:typeof pages){
    for(let i=routes.length-1;i>=0;i--){
     const page=routes[i]!
     const owned=page.file?.replace(/\\/g,'/').startsWith(ownPages)
     if(owned&&!enabled){routes.splice(i,1);continue}
     if(owned&&(page.path==='/logging'||page.path.startsWith('/logging/')))page.path=base+page.path.slice('/logging'.length)
     if(page.children)configure(page.children)
    }
   }
   configure(pages)
  })
  if(!enabled){
   nuxt.hook('components:extend',components=>{
    for(let i=components.length-1;i>=0;i--)if(components[i]!.filePath.replace(/\\/g,'/')===ownPanel)components.splice(i,1)
   })
   return
  }
  for(const path of [base,base+'/**']){
   const existing=nuxt.options.routeRules[path]
   nuxt.options.routeRules[path]={...existing,...(settings.loggingSignIn?{ssr:false}:{}),headers:{
    ...existing?.headers,'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'",
   }}
  }
 }],
})
