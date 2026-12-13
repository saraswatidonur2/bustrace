const http=require('http'),fs=require('fs'),crypto=require('crypto');
const DEMO=process.env.DEMO==='true',FILE='data.json';
let db={users:[],buses:[],routes:[],locations:[],journeys:[],reports:[]};
if(fs.existsSync(FILE))db=JSON.parse(fs.readFileSync(FILE));
const save=()=>fs.writeFileSync(FILE,JSON.stringify(db));
const id=()=>crypto.randomBytes(6).toString('hex');
const hash=(p,s=id())=>s+':'+crypto.scryptSync(p,s,32).toString('hex');
const addUser=(username,password,role)=>db.users.push({id:id(),username,pass:hash(password),role});
const need=(v,m)=>{if(!v)throw Error(m)};
const plate=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

if(!db.users.length){
 if(DEMO){
  ['admin','officer','driver'].forEach(r=>addUser(r,'demo1234',r));
  const stops=[['Majestic (demo)',12.9776,77.5713],['Town Hall (demo)',12.9634,77.5855],['Lalbagh (demo)',12.9507,77.5848],['Jayanagar (demo)',12.9299,77.5838]].map(([name,lat,lng])=>({name,lat,lng}));
  db.routes.push({id:'r1',name:'Demo Route 1',city:'Bengaluru',stops});
  db.buses.push({id:'b1',reg:'KA09AB1234',type:'City bus',routeId:'r1',driverId:db.users[2].id},{id:'sim',reg:'KA00DEMO01',type:'Fictional bus',routeId:'r1',driverId:null,sim:true});
  const P=(name,lat,lng)=>({name,lat,lng});
  db.routes.push({id:'r2',name:'Demo Route 2',city:'Bengaluru',stops:[stops[0],P('Double Road (demo)',12.955,77.596),stops[3]]},{id:'r3',name:'Demo Route 3',city:'Bengaluru',stops:[stops[2],P('Banashankari (demo)',12.925,77.5468)]});
  db.buses.push({id:'b2',reg:'KA00DEMO02',type:'Express (sample)',routeId:'r2',passes:['monthly'],fare:30,times:'07:45, 17:45'},{id:'b3',reg:'KA00DEMO03',type:'Ordinary (sample)',routeId:'r3',passes:['student','senior','monthly'],fare:15,times:'08:15, 18:15'});
  Object.assign(db.buses[0],{passes:['student','senior','monthly'],fare:20,times:'07:30, 17:30'});
  Object.assign(db.buses[1],{crowd:'full',sample:true});Object.assign(db.buses[2],{crowd:'moderate',sample:true});
 }else{need((process.env.ADMIN_PASSWORD||'').length>=10,'Set ADMIN_PASSWORD (10+ characters)');addUser('admin',process.env.ADMIN_PASSWORD,'admin')}
 save();
}

// Staff logins set in Render > Environment replace the stored ones at every start
for(const role of ['admin','officer','driver']){
 const key=role.toUpperCase(),pw=process.env[key+'_PASSWORD']||'',name=(process.env[key+'_USERNAME']||'').trim().toLowerCase();
 if(!pw&&!name)continue;
 if(pw&&pw.length<8){console.log(key+'_PASSWORD ignored: use 8+ characters');continue}
 let u=db.users.find(x=>x.role===role);
 const want=name||(u?u.username:role);
 if(!/^[a-z0-9_]{3,20}$/.test(want)||db.users.some(x=>x!==u&&x.username===want)){console.log(key+'_USERNAME ignored: use a free name of 3-20 letters, numbers or _');continue}
 if(!u){if(pw)addUser(want,pw,role)}else{u.username=want;if(pw)u.pass=hash(pw)}
 save();
}

function dist(a,b){const k=111320,x=(b.lng-a.lng)*k*Math.cos(a.lat*Math.PI/180),y=(b.lat-a.lat)*k;return Math.hypot(x,y)}
// nearest point on route: off = metres away, left = metres to destination
function onRoute(p,s){let best={off:1e12,left:0},after=0;
 for(let i=s.length-2;i>=0;i--){const a=s[i],b=s[i+1],len=dist(a,b),dx=b.lng-a.lng,dy=b.lat-a.lat;
  const t=Math.max(0,Math.min(1,((p.lng-a.lng)*dx+(p.lat-a.lat)*dy)/(dx*dx+dy*dy||1)));
  const off=dist(p,{lat:a.lat+t*dy,lng:a.lng+t*dx});
  if(off<best.off)best={off,seg:i,left:after+len*(1-t)};after+=len}
 return best}
const active=b=>db.journeys.find(j=>j.busId===b.id&&!j.end);
const points=b=>db.locations.filter(l=>l.busId===b.id);
function view(b){
 const r=db.routes.find(r=>r.id===b.routeId),j=active(b),all=j?points(b).filter(l=>l.journeyId===j.id):[],l=all.at(-1);
 const age=l?(Date.now()-l.time)/1000:null,status=!l?'unavailable':age<60?'live':age<300?'delayed':'unavailable';
 let eta=null,stopEta=[];
 if(r&&status==='live'&&l.accuracy<200&&all.length>2){const first=all.slice(-12)[0],sp=dist(first,l)/((l.time-first.time)/1000),o=onRoute(l,r.stops);
  if(sp>1.5&&o.off<500)eta=Math.ceil(o.left/sp/60);
   let after=0;for(let i=r.stops.length-1;i>o.seg;i--){stopEta[i]=Math.ceil(Math.max(0,o.left-after)/sp/60);after+=dist(r.stops[i-1],r.stops[i])}}
 return{id:b.id,reg:b.reg,type:b.type,route:r||null,journey:!!j,simulated:!!b.sim,crowd:b.crowd||'not reported',nextStop:l&&r?onRoute(l,r.stops).seg+1:null,status,stopEta,location:l?{lat:l.lat,lng:l.lng,accuracy:l.accuracy,time:l.time}:null,eta}
}
function alerts(){const out=[];
 for(const b of db.buses){const j=active(b);if(!j)continue;const v=view(b),h=points(b).filter(l=>l.journeyId===j.id),l=h.at(-1);
  if(Date.now()-(l?l.time:j.start)>300000)out.push({reg:b.reg,type:'Location updates stopped'});
  if(l&&v.route&&l.accuracy<200&&onRoute(l,v.route.stops).off>500)out.push({reg:b.reg,type:'Possible route deviation'});
  const old=l&&h.filter(p=>p.time<=l.time-600000).at(-1);
  if(old&&h.filter(p=>p.time>=old.time).every(p=>dist(p,l)<50))out.push({reg:b.reg,type:'Unusually long stop'});
  if(j.fast&&Date.now()-j.fast<600000)out.push({reg:b.reg,type:'Possible overspeeding'});
  if(j.brake&&Date.now()-j.brake<600000)out.push({reg:b.reg,type:'Possible harsh braking'})}
 return out}
function addPoint(b,lat,lng,accuracy,at){const j=active(b);need(j,'Start the journey first');
 const time=Number.isFinite(at)?at:Date.now();need(time>=j.start-60000&&time<=Date.now()+60000,'Old or invalid time');
 need([lat,lng,accuracy].every(Number.isFinite)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&accuracy>=0,'Invalid location');
 const p=points(b).filter(l=>l.journeyId===j.id).at(-1),sec=p?(time-p.time)/1000:0;
 if(sec>=3&&accuracy<50&&p.accuracy<50&&dist(p,{lat,lng})/sec*3.6>80)j.fast=Date.now();
 if(sec>=3&&sec<=10&&accuracy<50&&p.accuracy<50){const kmh=dist(p,{lat,lng})/sec*3.6;if(j.speed-kmh>30)j.brake=Date.now();j.speed=kmh}
 db.locations.push({busId:b.id,journeyId:j.id,lat,lng,accuracy,time});db.locations.sort((a,c)=>a.time-c.time);
 db.locations=db.locations.filter(l=>Date.now()-l.time<7*864e5);save()}

const hourIST=t=>new Date(t+198e5).getUTCHours();
function demandFor(b){const out={},now=Date.now(),r=db.routes.find(r=>r.id===b.routeId);for(const s of r?r.stops:[]){
 const all=(db.demand||[]).filter(x=>x.stop===s.name),days={};
 all.filter(x=>now-x.time>36e5&&hourIST(x.time)===hourIST(now)).forEach(x=>{const k=new Date(x.time+198e5).toDateString();days[k]=(days[k]||0)+1});
 const n=Object.values(days);out[s.name]={now:all.filter(x=>now-x.time<9e5).length,usual:n.length>=3?Math.round(n.reduce((a,c)=>a+c,0)/n.length):0}}return out}
const sessions={},hits={},otps={};
const limit=k=>{const n=hits[k]=(hits[k]||[]).filter(t=>Date.now()-t<60000);need(n.length<10,'Too many attempts. Wait a minute');n.push(Date.now())};
// OTP email through Brevo's web API (free Render services cannot use SMTP)
function sendOtp(to,code){fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':process.env.BREVO_API_KEY,'Content-Type':'application/json'},
 body:JSON.stringify({sender:{name:'BusTrace',email:process.env.MAIL_FROM},to:[{email:to}],subject:'Your BusTrace OTP',textContent:'Your OTP is '+code+'. It works for 10 minutes. If you did not ask for it, ignore this email.'})})
 .then(async r=>{if(!r.ok)console.log('OTP email failed: '+r.status+' '+await r.text())}).catch(e=>console.log('OTP email failed: '+e.message))}
function api(path,d,u,ip){
 const role=(...r)=>need(u&&r.includes(u.role),'Not allowed');
 const mine=()=>{role('driver');const b=db.buses.find(b=>b.driverId===u.id);need(b,'No bus assigned');return b};
 if(path==='data'){const al=alerts();return db.buses.map(b=>({...view(b),passes:b.passes||[],fare:b.fare??null,times:b.times||'',capacity:b.capacity||50,occupancy:(b.sim||b.sample||Date.now()-b.crowdAt<18e5)?b.crowd||null:null,demand:demandFor(b),safety:al.filter(a=>a.reg===b.reg).length+db.reports.filter(r=>r.open&&r.reg===b.reg).length}))}
 if(path==='search'){const b=db.buses.find(b=>b.reg===plate(d.reg));need(b,'This bus is not registered');return view(b)}
 if(path==='routes')return db.routes;
 if(path==='find')return db.buses.map(view).filter(b=>{const r=b.route;if(!r||(r.city||'')!==d.city)return false;const n=r.stops.map(s=>s.name),a=n.indexOf(d.from),z=n.indexOf(d.to);return(!d.from||a>=0)&&(!d.to||z>=0)&&(!d.from||!d.to||a<z)});
 if(path==='notices')return(db.notices||[]).slice(-3).reverse();
 if(path==='announce'){role('officer','admin');const t=String(d.text||'').trim().slice(0,200);need(t,'Write a message');(db.notices=db.notices||[]).push({text:t,time:Date.now()});save();return{ok:true}}
 if(path==='crowd'){const b=mine();need(['empty','moderate','full'].includes(d.level),'Invalid level');b.crowd=d.level;b.crowdAt=Date.now();save();return{ok:true}}
 if(path==='forgot'){limit(ip);need(process.env.BREVO_API_KEY&&process.env.MAIL_FROM,'Password reset is not set up yet');
  const x=db.users.find(x=>x.username===String(d.username||'').trim().toLowerCase()&&x.role==='public'&&x.email);
  if(x&&!(otps[x.id]&&Date.now()-otps[x.id].sent<60000)){const code=String(crypto.randomInt(100000,1000000));otps[x.id]={h:hash(code),sent:Date.now(),tries:0};sendOtp(x.email,code)}
  return{ok:true}}
 if(path==='reset'){limit(ip);const pw=String(d.password||'');need(pw.length>=8,'New password needs 8+ characters');
  const x=db.users.find(x=>x.username===String(d.username||'').trim().toLowerCase()),o=x&&otps[x.id];
  need(o&&Date.now()-o.sent<6e5&&o.tries<5,'OTP is wrong or expired');o.tries++;
  need(hash(String(d.otp||'').trim(),o.h.split(':')[0])===o.h,'OTP is wrong or expired');
  x.pass=hash(pw);delete otps[x.id];for(const t in sessions)if(sessions[t].id===x.id)delete sessions[t];save();return{ok:true}}
 if(path==='register'||path==='login'){
  const n=hits[ip]=(hits[ip]||[]).filter(t=>Date.now()-t<60000);need(n.length<10,'Too many attempts. Wait a minute');n.push(Date.now());
  const name=String(d.username||'').trim().toLowerCase(),pw=String(d.password||'');let x=db.users.find(x=>x.username===name);
  if(path==='register'){need(/^[a-z0-9_]{3,20}$/.test(name)&&pw.length>=8,'Username 3-20 characters, password 8+');need(!x,'Username taken');const email=String(d.email||'').trim().toLowerCase();need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Enter your email for password reset');addUser(name,pw,'public');x=db.users.at(-1);x.email=email;save()}
  need(x&&hash(pw,x.pass.split(':')[0])===x.pass,'Wrong username or password');
  const token=crypto.randomBytes(24).toString('hex');sessions[token]={id:x.id,exp:Date.now()+288e5};return{token,username:x.username,role:x.role}}
 if(path==='report'){const b=db.buses.find(b=>b.reg===plate(d.reg));need(b,'Enter a registered bus number');const text=String(d.text||'').trim().slice(0,300);need(text,'Describe the incident');need(u,'Log in to report');
  db.reports.push({id:id(),reg:b.reg,text,by:u.role,time:Date.now(),open:true,lat:Number.isFinite(d.lat)?d.lat:null,lng:Number.isFinite(d.lng)?d.lng:null});save();return{ok:true}}
 if(path==='waiting'){need(u,'Log in to share this');need(db.routes.some(r=>r.stops.some(s=>s.name===d.stop)),'Unknown stop');db.demand=(db.demand||[]).filter(x=>Date.now()-x.time<60*864e5);
  if(!db.demand.some(x=>x.by===u.id&&x.stop===d.stop&&Date.now()-x.time<6e5)){db.demand.push({stop:d.stop,by:u.id,missed:!!d.missed,time:Date.now()});save()}return{ok:true}}
 if(path==='driver')return view(mine());
 if(path==='journey'){const b=mine(),j=active(b);if(d.start&&!j)db.journeys.push({id:id(),busId:b.id,start:Date.now(),end:null});if(!d.start&&j)j.end=Date.now();save();return view(b)}
 if(path==='location'){const b=mine();addPoint(b,d.lat,d.lng,d.accuracy,d.time);return{ok:true}}
 if(path==='officer'){role('officer','admin');return{buses:db.buses.map(view),alerts:alerts(),reports:db.reports.filter(r=>r.open),journeys:db.journeys.slice(-20).reverse().map(j=>({...j,reg:db.buses.find(b=>b.id===j.busId)?.reg}))}}
 if(path==='resolve'){role('officer','admin');const r=db.reports.find(r=>r.id===d.id);need(r,'Not found');r.open=false;save();return{ok:true}}
 if(path==='admin'){role('admin');return{users:db.users.map(({id,username,role})=>({id,username,role})),routes:db.routes,buses:db.buses}}
 if(path==='addUser'){role('admin');const name=String(d.username||'').trim().toLowerCase();need(/^[a-z0-9_]{3,20}$/.test(name)&&String(d.password).length>=8&&['driver','officer','admin','public'].includes(d.role),'Check username, password (8+) and role');need(!db.users.some(x=>x.username===name),'Username taken');addUser(name,d.password,d.role);save();return{ok:true}}
 if(path==='addRoute'){role('admin');const stops=String(d.stops||'').trim().split('\n').map(s=>{const[name,a,o]=s.split(',');return{name:name.trim().slice(0,60),lat:+a,lng:+o}});
  need(d.name&&stops.length>1&&stops.every(s=>s.name&&s.lat&&s.lng),'Need a name and 2+ lines: stop,lat,lng');db.routes.push({id:id(),name:String(d.name).slice(0,60),city:String(d.city||'').trim().slice(0,40),stops});save();return{ok:true}}
 if(path==='addBus'){role('admin');const reg=plate(d.reg);need(reg.length>5&&db.routes.some(r=>r.id===d.routeId),'Enter a valid number and route');need(!db.buses.some(b=>b.reg===reg),'Bus already registered');
  need(!d.driverId||db.users.some(x=>x.id===d.driverId&&x.role==='driver'),'Invalid driver');db.buses.forEach(b=>{if(b.driverId===d.driverId)b.driverId=null});
  db.buses.push({id:id(),reg,type:String(d.type||'Bus').slice(0,30),routeId:d.routeId,driverId:d.driverId||null,passes:String(d.passes||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean),fare:d.fare?+d.fare:null,times:String(d.times||'').slice(0,100),capacity:+d.capacity>0?+d.capacity:50});save();return{ok:true}}
 throw Error('Unknown request')}

if(DEMO){const b=db.buses.find(b=>b.sim);let t=0;if(b){if(!active(b))db.journeys.push({id:id(),busId:b.id,start:Date.now(),end:null});
 setInterval(()=>{const s=db.routes.find(r=>r.id===b.routeId).stops;t=(t+.025)%(s.length-1);const i=Math.floor(t),f=t-i,a=s[i],c=s[i+1];if(active(b))addPoint(b,a.lat+(c.lat-a.lat)*f,a.lng+(c.lng-a.lng)*f,10)},5000)}}

http.createServer((req,res)=>{
 if(req.url==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(fs.readFileSync(__dirname+'/public/sw.js'))}
 if(!req.url.startsWith('/api/')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/public/index.html'))}
 let body='';req.on('data',c=>{body+=c;if(body.length>1e4)req.destroy()});
 req.on('end',()=>{let code=200,out;try{
  const s=sessions[(req.headers.authorization||'').slice(7)],u=s&&s.exp>Date.now()?db.users.find(x=>x.id===s.id):null;
  need(req.method==='POST','Use POST');out=api(req.url.slice(5),JSON.parse(body||'{}')||{},u,req.socket.remoteAddress)}catch(e){code=400;out={error:e.message}}
  res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(out))})
}).listen(process.env.PORT||3000,()=>console.log('BusTrace running on port '+(process.env.PORT||3000)));
