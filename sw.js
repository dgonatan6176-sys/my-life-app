'use strict'
// Only the public application shell. Never intercept Supabase, auth callbacks or arbitrary requests.
const root=self.registration.scope
// CacheStorage is shared by all service workers on this origin.
const prefix='modo:public:'+encodeURIComponent(root)+':'
const VERSION=prefix+'cup-2.0.0-growth15'
const authAsset='auth.js?v=60'
const assets=[
  authAsset,'shelf-objects.png','shelf-cranes.png','live.js?v=1','task-tools.js?v=4','style.css?v=7','modo.css?v=3','plants.css?v=3','ivory.css?v=29',
  'dal.js?v=4','personal.js?v=3','connections.js?v=4','app.js?v=6','habits.js?v=9','planner.js?v=15','finance.js?v=20',
  'plant-art.js?v=1','plants.js?v=11','settings.js?v=24','home.js?v=23','menu.js?v=5','analytics.js?v=3',
  'pilot/ui.js?v=19','pilot/sync.js?v=12','calendar.js?v=6','library.js?v=5','growth.js?v=15','plant-model.js?v=2','habit-model.js?v=1','pilot/planner.mjs','manrope.ttf','manifest.webmanifest?cup=mosaic1',
  'icon-192.png?cup=mosaic1','icon-512.png?cup=mosaic1','apple-touch-icon.png?cup=mosaic1','icon-152.png?cup=mosaic1','icon-167.png?cup=mosaic1','favicon-32.png?cup=mosaic1'
]
const paths=new Set(assets.map(path=>new URL(path,root).href))
const shell=new URL('index.html',root).href
async function install(){
  const cache=await caches.open(VERSION)
  const files=[shell,...paths]
  async function save(url){
    const response=await fetch(url===shell?root:url,{cache:'reload',redirect:'error',credentials:'same-origin'})
    if(!response.ok||response.redirected)throw Error('Missing asset')
    const type=response.headers.get('content-type')||''
    if(url===shell){
      const html=await response.clone().text()
      if(!html.includes('id="private-app"')||!html.includes(authAsset))throw Error('Unexpected shell')
    }else if(type.includes('text/html'))throw Error('Unexpected login page')
    await cache.put(url,response)
  }
  await Promise.all(files.map(async url=>{
    try {await save(url)}
    catch(e){
      for(const client of await self.clients.matchAll({includeUncontrolled:true,type:'window'})){
        client.postMessage({modoInstallError:new URL(url).pathname+' · '+e.message})
      }
      throw e
    }
  }))
}
// Existing tabs keep their loaded code. Only take over after the full shell is cached.
self.addEventListener('install',event=>event.waitUntil(install().then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith(prefix)&&name!==VERSION)await caches.delete(name)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET')return
  const url=new URL(req.url)
  if(paths.has(url.href)){
    event.respondWith(caches.open(VERSION).then(cache=>cache.match(url.href)).then(hit=>hit||fetch(req)))
    return
  }
  if(req.mode!=='navigate'||![root,shell].includes(url.origin+url.pathname))return
  if([...url.searchParams.keys()].some(k=>!['planner','habits','finance','plants','v'].includes(k)))return
  // Never replace an actual denial or redirect with a cached page.
  event.respondWith(fetch(req).catch(async error=>{
    const html=await (await caches.open(VERSION)).match(shell)
    if(!html)throw error
    return html
  }))
})
self.addEventListener('message',event=>{
  if(event.data==='modo-ready'&&event.ports[0]){
    event.waitUntil((async()=>{
      const cache=await caches.open(VERSION)
      const complete=(await Promise.all([shell,...paths].map(url=>cache.match(url)))).every(Boolean)
      event.ports[0].postMessage({version:VERSION,complete,authURL:new URL(authAsset,root).href})
    })())
  }
})
