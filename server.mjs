import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,mkdirSync} from 'node:fs'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
const {PORT=8080,DATA_DIR='.local',ACCESS}=process.env
const keys=JSON.parse(ACCESS), content=JSON.parse(readFileSync('portal.json'))
mkdirSync(DATA_DIR,{recursive:true})
const db=new DatabaseSync(DATA_DIR+'/pilot.db')
db.exec('PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS pilot(id INTEGER PRIMARY KEY, body TEXT)')
const save=db.prepare('REPLACE INTO pilot VALUES(1,?)')
const load=()=>JSON.parse(db.prepare('SELECT body FROM pilot WHERE id=1').get()?.body||'null')||{day:0,started:false,tasks:{},messages:[],history:[],stars:[],seen:[],notes:{},answers:{},extra:[],feedback:{},private:{},revision:0}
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
const {op,id,value,login,password,revision,context}=JSON.parse(raw)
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
const role=auth.role,staff=role==='mentor'||role==='manager',s=load()
const items=[...content.plan[s.day].items,...s.extra.filter(x=>x.day===s.day)]
const text=()=>{check(typeof value==='string'&&value.trim()&&value.length<=1500,'Введите текст до 1500 символов');return value.trim()}
const isTask=()=>check(s.day<14&&items.some(x=>x.id===id)&&s.started)
if(!['login','read'].includes(op)){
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
save.run(JSON.stringify(s))
}
if(!staff){delete s.private;delete s.history}else delete s.notes
send({role,s,content})
}catch(e){send({error:['Нет доступа','Введите текст до 1500 символов','Проверьте логин и пароль','Повторите через минуту','Данные обновились. Обновите страницу.','Проверьте все задания'].includes(e.message)?e.message:'Ошибка запроса'},400)}
})
server.listen(+PORT,process.env.LOCAL?'127.0.0.1':'0.0.0.0')
