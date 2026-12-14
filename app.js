const main=document.querySelector('main'),esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let role,s,c,tab=0,day,book,focusLabel='',busy=false
const art='<svg viewBox="0 0 310 300" fill="none" stroke="#e5c28a" stroke-width="1.6"><circle cx="158" cy="144" r="127" stroke-opacity=".35"/><circle cx="158" cy="144" r="118" stroke-dasharray="1 5"/><path d="M56 98Q158 212 260 98Z" fill="#285344"/><path d="M74 116Q158 197 242 116Z" fill="#bd7745"/><ellipse cx="158" cy="98" rx="102" ry="9"/><path d="M156 155V220Q153 235 112 239Q158 247 204 239Q163 235 160 220V155M85 100Q145 89 146 40Q92 45 85 100M86 100L136 52M102 84L105 60M111 75L134 73M203 114L249 39M219 87Q196 45 237 27Q248 58 219 87M220 88Q255 84 268 57Q230 55 220 88"/><circle cx="187" cy="92" r="28" fill="#dc9553"/><circle cx="187" cy="92" r="23"/><path d="M187 69V115M164 92H210M171 76L203 108M171 108L203 76M50 158v30m-15-15h30M248 167v22m-11-11h22"/></svg>'
const btn=(a,t,i='',style='alt')=>'<button type="button" class="'+style+'" data-a="'+a+'" data-i="'+i+'">'+esc(t)+'</button>'
const form=(a,t,i='',fields='',v='')=>'<form data-op="'+a+'" data-i="'+i+'">'+fields+'<textarea name="value" maxlength="1500" placeholder="Комментарий или ответ">'+esc(v)+'</textarea><button>'+t+'</button></form>'
const historyLabels={solo:'Самостоятельно',help:'С помощью',redo:'Повторить',failed:'Не выполнено'}
const status={done:'Подтверждено',pending:'На проверке',redo:'Доработка'}
const dt=t=>new Date(t).toLocaleString('ru-RU')
const header='<header><div><strong>Мрия / Академия</strong><small>Дача Аладьиной · Бар</small></div>'
async function api(op,args={}){
if(busy)return;busy=true
try{
let r=await fetch('/api',{method:'POST',headers:{'X-Portal':'1','Content-Type':'application/json'},body:JSON.stringify({op,revision:s?.revision,...args})})
let d=await r.json()
if(d.error){alert(d.error);if(s&&d.error.startsWith('Данные'))location.reload();return}
role=d.role;s=d.s;c=d.content
if(!role){tab=0;book=day=undefined;focusLabel=''}
if(op==='finish')day=s.day
if(op==='login')tab=0
render()
}catch(e){alert('Не удалось загрузить данные. Обновите страницу.')}finally{busy=false}
}
function render(){
if(!role){main.innerHTML=header+'</header><section class="hero">'+art+'<small>Школа барного мастерства</small><h1>Академия бара</h1><p>Моя программа обучения в «Даче Аладьиной»</p></section><article class="login"><h3>Вход в кабинет</h3><form data-op="login"><label>Логин<input name="login" required autocomplete="username" autocapitalize="none"></label><label>Пароль<input type="password" name="password" required autocomplete="current-password"></label><button>Войти</button></form><small>Пилотная версия · Только тестовые данные</small></article>';return}
const staff=role!=='student',labels={student:'Стажёр',mentor:'Наставник',manager:'Руководитель'}
const tasks=Object.values(s.tasks),done=tasks.filter(t=>t.status==='done').length,pending=tasks.filter(t=>t.status==='pending').length,total=62+s.extra.length
const tabs=[staff?'Моя группа':'Сегодня','План','База знаний','Вопросы','Аттестация']
let html=header+'<div class="row">'+labels[role]+btn('read','Обновить')+btn('logout','Выйти')+'</div></header><nav>'+tabs.map((t,i)=>btn('tab',t,i,i===tab?'on':'')).join('')+'</nav>'
const active=c.plan[s.day],num=n=>String(n+1).padStart(2,'0')
if(tab===0){
html+='<section class="hero">'+art+'<small>'+(staff?'1 стажёр · Бармен':'Бармен · Моя адаптация')+'</small><h1>'+esc(active.title)+'</h1><p>Смена '+num(s.day)+' из 15 · '+(s.day===14?'Демонстрация':s.started?'В работе':'Ожидает начала')+'</p>'+btn('day',staff?'Посмотреть прогресс →':s.started?'Продолжить обучение →':'К программе →',s.day)+'</section><h2>'+(staff?'Стажёр · учебный профиль':'Мой прогресс')+'</h2><div class="grid"><article><small>Практика · '+done+' из '+total+'</small><h2>'+Math.round(done/total*100)+'%</h2><progress max="'+total+'" value="'+done+'"></progress></article><article><small>Ожидают проверки</small><h2>'+pending+' заданий</h2>'+btn('day',staff?'К проверке':'Мои задания',s.day)+'</article></div>'
html+='<article><h3>Обратная связь</h3>'+Object.entries(s.feedback).map(([k,v])=>'<p>Смена '+(+k+1)+' · '+esc(v)+'</p>').join('')+(Object.keys(s.feedback).length?'':'Здесь появятся рекомендации наставника.')+'</article>'
if(staff)html+='<details><summary>История работы</summary>'+s.history.slice().reverse().map(h=>'<p>'+dt(h.time)+' · '+({start:'Начало смены',finish:'Переход',review:'Проверка',submit:'Сдача',seen:'Чтение',answer:'Ответ',feedback:'Комментарий',add:'Новое задание'}[h.op]||h.op)+' '+esc(h.id)+' '+esc(historyLabels[h.context]||'')+' '+esc(h.value)+'</p>').join('')+'</details>'
}
if(tab===1){
if(day==null)html+='<h1>План адаптации</h1><p>Теория доступна заранее. Практика открывается по сменам.</p><div class="line">'+c.plan.map((d,i)=>btn('day',num(i)+'　'+d.title+(i<s.day?' ✓':i===s.day?' · Сейчас':''),i,i===s.day?'':'alt')).join('')+'</div>'
else{
let d=c.plan[day],current=day===s.day
html+=btn('tab','← Все смены',1)+'<h1>'+num(day)+' · '+esc(d.title)+'</h1>'
if(day===14)html+=btn('tab','Демонстрация экзамена',4)
else{
if(day>0)html+='<article><small>Закрепление материала</small>'+btn('day','Повторить · '+c.plan[day-1].title,day-1)+'</article>'
if(current&&!s.started)html+=staff?'Стажёр ещё не начал смену':btn('start','Начать смену','','')
let items=d.items.concat(s.extra.filter(x=>x.day===day))
for(const x of items){
let t=s.tasks[x.id]||{},open=current&&s.started
html+='<article><div class="row"><h3>'+esc(x.title)+'</h3><span class="tag">'+(status[t.status]||'Не начато')+'</span></div>'
if(x.points)html+='<p>'+esc(x.points)+'</p><small>Ожидаемый результат</small><p>'+esc(x.goal)+'</p><details><summary>Теория · Материал в разработке</summary><p>'+esc(x.refs)+'</p></details>'
html+='<small>Практика</small><p>'+esc(x.task)+'</p>'
if(t.note)html+='<p>От стажёра · '+esc(t.note)+'</p>'
if(t.grade)html+='<p>'+historyLabels[t.grade]+' · '+esc(t.comment)+'</p>'
if(open&&!staff&&(!t.status||t.status==='redo'))html+=form('submit','На проверку',x.id)
if(open&&staff&&t.status==='pending')html+=form('review','Сохранить решение',x.id,'<select name="context">'+Object.entries(historyLabels).map(([a,b])=>'<option value="'+a+'">'+b+'</option>').join('')+'</select>')
html+=btn('ask','Обсудить',x.id)+'</article>'
}
if(staff&&current){
html+='<details><summary>Добавить индивидуальное задание</summary>'+form('add','Назначить')+'</details><details><summary>Итоги смены</summary>'+form('feedback','Отправить стажёру','','',s.feedback[day]||'Что получилось — \nПовторить — \nРекомендации — ')+'</details><details><summary>Служебная заметка</summary>'+form('private','Сохранить','','',s.private[day])+'</details>'
if(items.every(x=>s.tasks[x.id]?.status==='done'))html+=btn('finish','Завершить смену','','')
}
}
}}
if(tab===2){
if(book==null)html+='<h1>База знаний</h1><input id="search" type="search" placeholder="Найти по названию или тексту"><div id="results"></div>'
else{
let b=c.books[book];html+=btn('tab','← Библиотека',2)+'<h1>'+b.title+'</h1><p>Учебная презентация · предварительный просмотр</p>'+btn('ask','Задать вопрос','b'+book)
if(!staff)html+=btn('star',s.stars.includes(book)?'★ В избранном':'☆ В избранное',book)
html+=b.slides.map(({lines:l})=>'<article><small>'+esc(l[0])+'</small><h3>'+esc(l[1])+'</h3>'+l.slice(2).map(t=>'<p>'+esc(t)+'</p>').join('')+'</article>').join('')
if(!staff)html+=btn('seen',s.seen.includes(book)?'Прочитано ✓':'Отметить прочитанным',book)+form('note','Сохранить личную заметку',book,'',s.notes[book])
}}
if(tab===3)html+='<h1>Вопросы и ответы</h1>'+s.messages.map(m=>'<article><small>'+labels[m.role]+' · '+dt(m.time)+' · '+esc(m.context)+'</small><p>'+esc(m.text)+'</p></article>').join('')+form('message','Отправить','', '<label>Тема<input name="context" value="'+esc(focusLabel)+'"></label>')
if(tab===4)html+='<h1>Итоговая аттестация</h1><span class="tag">Демонстрация · без допуска</span><p>Пять пробных заданий. Обязательные блоки требуют наполнения. Итоговый балл не рассчитывается.</p>'+c.demo.map((q,i)=>'<article><small>'+esc(q.code)+'</small><p>'+esc(q.text)+'</p>'+(staff?esc(s.answers[i]||'Нет заметок'):form('answer','Сохранить ответ',i,'',s.answers[i]))+'</article>').join('')
main.innerHTML=html+'<p><small>Пилот · Только тестовые данные</small></p>'
if(document.querySelector('#results'))search('')
}
function search(v){
const hit=x=>JSON.stringify(x).toLowerCase().includes(v.toLowerCase().trim())
document.querySelector('#results').innerHTML=c.books.map((b,i)=>hit(b)?'<article><small>'+(s.stars.includes(i)?'★ Избранное · ':'')+b.slides.length+' разделов</small><h3>'+b.title+'</h3>'+btn('book','Читать →',i)+'</article>':'').join('')+c.plan.map((d,i)=>hit(d)?btn('day',d.title,i):'').join(' ')||'Ничего не найдено'
}
main.oninput=e=>{if(e.target.id==='search')search(e.target.value)}
main.onsubmit=e=>{e.preventDefault();const f=e.target;api(f.dataset.op,{...Object.fromEntries(new FormData(f)),id:f.dataset.i===''?undefined:+f.dataset.i})}
main.onclick=e=>{
const {a,i}=e.target.dataset;if(!a)return
if(a==='tab'){tab=+i;book=day=undefined;focusLabel=''}
else if(a==='day'){tab=1;day=+i}
else if(a==='book'){tab=2;book=+i}
else if(a==='ask'){focusLabel=i.startsWith('b')?c.books[book].title:'Смена '+(day+1)+' · '+[...c.plan[day].items,...s.extra].find(x=>x.id===+i).title;tab=3}
else return api(a,i?{id:+i}:{})
render();scrollTo(0,0)
}
api('read')
