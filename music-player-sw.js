const page=new URL('music-player.html',self.location.href).href;
const shell='ai1-player-shell-1';
async function fresh(){
 const r=await fetch(page,{cache:'no-store'});
 if(!r.ok||!(await r.clone().text()).includes('<!-- AI1-END -->'))throw Error('incomplete');
 const c=await caches.open(shell);await c.put(page,r.clone());return r;
}
self.addEventListener('install',e=>e.waitUntil(fresh().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.mode!=='navigate'||u.origin+u.pathname!==page)return;
 e.respondWith(fresh().catch(async()=> (await (await caches.open(shell)).match(page))||Response.error()));
});
