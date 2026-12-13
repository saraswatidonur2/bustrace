const C='bt1',A=['/','https://unpkg.com/leaflet@1.9.4/dist/leaflet.css','https://unpkg.com/leaflet@1.9.4/dist/leaflet.js','https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'];
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(A))));
addEventListener('fetch',e=>{const u=e.request.url;if(e.request.method!=='GET'||!(A.includes(u)||new URL(u).pathname==='/'))return;
 e.respondWith(fetch(e.request).then(r=>{const x=r.clone();caches.open(C).then(c=>c.put(e.request,x));return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
