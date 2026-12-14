import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,mkdirSync} from 'node:fs'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
const {PORT=8080,DATA_DIR='.local',ACCESS}=process.env
const content=JSON.parse(readFileSync('portal.json'))
function readAccounts(){
 try{
  const keys=process.env.LOCAL
   ? {...JSON.parse(ACCESS),...JSON.parse(process.env.TEST_ACCESS||'{}')}
   : JSON.parse(readFileSync(DATA_DIR+'/pilot-access.json','utf8'))
  if(!keys.student||!keys.manager||Object.entries(keys).some(([k,v])=>
   !/^(student|mentor|manager|test[1-3])$/.test(k)||!Array.isArray(v)||v.length!==2||
   !/^[a-f0-9]{32}$/.test(v[0])||!/^[a-f0-9]{64}$/.test(v[1])))throw Error()
  return keys
 }catch{throw Error('Missing or invalid account configuration')}
}
const keys=readAccounts()
mkdirSync(DATA_DIR,{recursive:true})
const db=new DatabaseSync(DATA_DIR+'/pilot.db')
db.exec('PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS pilot(id INTEGER PRIMARY KEY, body TEXT)')
const students=['student','test1','test2','test3'].filter(k=>Object.hasOwn(keys,k))
db.exec('CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, author TEXT, body TEXT, created INTEGER)')
const save=db.prepare('REPLACE INTO pilot VALUES(?,?)')
const load=slot=>JSON.parse(db.prepare('SELECT body FROM pilot WHERE id=?').get(slot)?.body||'null')||{day:0,started:false,tasks:{},messages:[],history:[],stars:[],seen:[],notes:{},answers:{},extra:[],feedback:{},private:{},revision:0}
// Practice uses only source slide titles and their accompanying statements.
const deck=content.books.flatMap((book,b)=>
 book.slides.flatMap(({lines},i)=>{
  if(!(b===0?i>=2&&i<=13:[3,5,6,8,10,13,14,15,16].includes(i)))return []
  return [{id:b*100+i,title:lines[1],hint:lines[2],book:b}]
 }))
const pick=id=>deck.find(x=>x.id===id)
const publicContent=structuredClone(content)
publicContent.books[0].slides=publicContent.books[0].slides.filter(x=>x.lines[1]!=='Ключ к заданиям')
db.exec('CREATE TABLE IF NOT EXISTS profiles(role TEXT PRIMARY KEY, body TEXT)')
function profile(role){
 return JSON.parse(db.prepare('SELECT body FROM profiles WHERE role=?').get(role)?.body||'null')||{name:'',rounds:[],missed:[],seq:0}
}
function shuffle(a){
 const out=[...a]
 for(let i=out.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]
 }
 return out
}
function practice(p,op,id,value,now){
 if(op==='nickname'){
  check(typeof value==='string'&&value.trim().length>0&&value.length<=40)
  p.name=value.trim();return
 }
 if(op==='play'){
  check(['quiz','pairs','cards','retry'].includes(value))
  const ids=shuffle(value==='retry'?p.missed:deck.map(x=>x.id)).slice(0,value==='pairs'?4:5)
  check(ids.length)
  p.game={mode:value,start:now,ids,options:shuffle(ids),events:[],step:0}
 }else{
  const g=p.game
  check(g&&!g.end)
  if(op==='quit'){delete p.game;return}
  if(op==='next'){check(g.result);delete g.result;g.step++}
  else{
   check(op==='guess'&&!g.result)
   const pair=g.mode==='pairs',card=g.mode==='cards'
   check(g.ids.includes(id)&&(pair?!g.events.some(e=>e.id===id&&e.ok):id===g.ids[g.step]))
   check(card?['know','repeat'].includes(value):g.options.includes(value))
   if(pair)check(!g.events.some(e=>e.ok&&e.id===value))
   const ok=card?value==='know':value===id
   const event={id,value,ok,time:now}
   g.events.push(event)
   if(!ok&&!p.missed.includes(id))p.missed.push(id)
   if(ok&&g.mode!=='pairs')p.missed=p.missed.filter(x=>x!==id)
   if(pair){if(ok)g.step++}
   else g.result=event
  }
  if(g.step===g.ids.length){
   g.end=now;p.rounds.unshift(g);p.rounds.length=Math.min(100,p.rounds.length)
  }
 }
 const g=p.game
 if(!g.end&&g.mode!=='pairs'&&!g.result){
  const answer=g.ids[g.step]
  g.options=shuffle([answer,...shuffle(deck.filter(t=>t.id!==answer&&t.book===pick(answer).book)).slice(0,3).map(t=>t.id)])
 }
}
const sessions=new Map(), failures=new Map()
const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']}
const deny=(msg='Нет доступа')=>{throw Error(msg)}
const check=(x,msg)=>{if(!x)deny(msg)}
const server=http.createServer(async(req,res)=>{
res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
res.setHeader('Cache-Control','no-store')
res.setHeader('X-Content-Type-Options','nosniff')
const send=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v))}
try{
const path=req.url.split('?')[0]
if(req.method==='GET'&&Object.hasOwn(files,path)){let [file,type]=files[path];res.setHeader('Content-Type',type+'; charset=utf-8');return res.end(readFileSync(file))}
if(path==='/health')return send({ok:true})
check(path==='/api'&&req.method==='POST'&&req.headers['x-portal']==='1')
let raw='';req.setEncoding('utf8');for await(const chunk of req){raw+=chunk;check(raw.length<12000)}
const {op,id,value,login,password,revision,context,target:expected}=JSON.parse(raw)
const now=Date.now(), sid=req.headers.cookie?.match(/(?:^|; *)hr=([a-f0-9]+)/)?.[1]
let auth=sessions.get(sid)
if(op==='login'){
check(typeof login==='string'&&typeof password==='string'&&password.length<128)
const k=Object.hasOwn(keys,login)?login:'unknown'
const attempts=(failures.get(k)||[]).filter(t=>now-t<60000)
check(attempts.length<8,'Повторите через минуту')
failures.set(k,[...attempts,now])
const [salt,hash]=keys[k]||keys.student
check(timingSafeEqual(scryptSync(password,salt,32),Buffer.from(hash,'hex'))&&k!=='unknown','Проверьте логин и пароль')
failures.delete(k)
const token=randomBytes(32).toString('hex')
auth={role:k,until:now+28800000};sessions.set(token,auth)
res.setHeader('Set-Cookie','hr='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(process.env.LOCAL?'':'; Secure'))
}
if(op==='logout'){sessions.delete(sid);return send({})}
if(!auth||auth.until<now)return send({},401)
const account=auth.role,staff=account==='mentor'||account==='manager',role=staff?account:'student'
if(op==='switch'){check(staff&&students.includes(value));auth.target=value}
const target=staff?(auth.target||'student'):account
check(students.includes(target))
if(staff&&!['login','read','switch'].includes(op))check(expected===target,'Данные обновились. Обновите страницу.')
const slot=1+['student','test1','test2','test3'].indexOf(target),s=load(slot)
const items=[...content.plan[s.day].items,...s.extra.filter(x=>x.day===s.day)]
const text=()=>{check(typeof value==='string'&&value.trim()&&value.length<=1500,'Введите текст до 1500 символов');return value.trim()}
const isTask=()=>check(s.day<14&&items.some(x=>x.id===id)&&s.started)
const me=profile(account)
if(op==='report'){
 check(!staff)
 db.prepare('INSERT INTO reports(author,body,created) VALUES(?,?,?)').run(account,text(),now)
}else 
if(['play','guess','next','quit','nickname'].includes(op)){
 check(context===me.seq,'Данные обновились. Обновите страницу.')
 practice(me,op,id,value,now)
 me.seq++
 db.prepare('REPLACE INTO profiles VALUES(?,?)').run(account,JSON.stringify(me))
}else if(!['login','read','switch'].includes(op)){
check(revision===s.revision,'Данные обновились. Обновите страницу.')
const t=s.tasks[id]||{}
switch(op){
case 'start':check(!staff&&!s.started&&s.day<14);s.started=true;break
case 'submit':isTask();check(!staff&&(!t.status||t.status==='redo'));s.tasks[id]={status:'pending',note:value?text():''};break
case 'review':isTask();check(staff&&t.status==='pending'&&['solo','help','redo','failed'].includes(context));t.comment=value||['redo','failed'].includes(context)?text():'';t.status=['solo','help'].includes(context)?'done':'redo';t.grade=context;break
case 'add':check(staff&&s.day<14);s.extra.push({day:s.day,id:1000+s.extra.length,task:text(),title:'От наставника'});break
case 'finish':check(staff&&s.started&&s.day<14&&items.every(x=>s.tasks[x.id]?.status==='done'),'Проверьте все задания');s.day++;s.started=false;break
case 'message':s.messages.push({role,text:text(),time:now,context:String(context||'').slice(0,100)});break
case 'feedback':case 'private':check(staff);s[op][s.day]=text();break
case 'note':check(!staff&&[0,1].includes(id));s.notes[id]=text();break
case 'star':case 'seen':check(!staff&&[0,1].includes(id));{let a=op==='star'?s.stars:s.seen;if(!a.includes(id))a.push(id);else if(op==='star')a.splice(a.indexOf(id),1)}break
case 'answer':check(!staff&&Number.isInteger(id)&&content.demo[id]);s.answers[id]=text();break
default:deny()
}
s.revision++
if(!['note','star','private','message'].includes(op))s.history.push({op,role,id,context,value,time:now,day:s.day})
save.run(slot,JSON.stringify(s))
}
if(!staff){delete s.private;delete s.history}else delete s.notes
const reports=account==='manager'?db.prepare('SELECT * FROM reports ORDER BY id DESC').all():db.prepare('SELECT * FROM reports WHERE author=? ORDER BY id DESC').all(account)
send({account,target,students:staff?students:undefined,reports,role,s,content:staff?content:publicContent,me,deck,studentRounds:staff?profile(target).rounds:undefined})
}catch(e){send({error:['Нет доступа','Введите текст до 1500 символов','Проверьте логин и пароль','Повторите через минуту','Данные обновились. Обновите страницу.','Проверьте все задания'].includes(e.message)?e.message:'Ошибка запроса'},400)}
})
server.listen(+PORT,process.env.LOCAL?'127.0.0.1':'0.0.0.0')
