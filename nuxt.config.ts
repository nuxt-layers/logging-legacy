export default defineNuxtConfig({
 runtimeConfig: { logging: { presentation: false, api: 'inherit', producerApi: false, origin: '' }, public: { loggingPresentation: false, loggingSignIn: '', loggingQueryDefaults: { tenantId: '', source: '', autoLoad: false } } },
 routeRules: { '/logging/**': { headers: { 'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY' } }, '/logging': { headers: { 'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY' } } },
})
