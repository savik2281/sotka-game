/* server.js · СОТКА · сайт + онлайн-рейтинг + бот (финальная версия).
   PowerShell:  $env:BOT_TOKEN="123:ABC"; $env:WEBAPP_URL="https://твоя-ссылка"; node server.js
   Рядом лежат index.html и app.js. */
"use strict";
const http=require('http'),https=require('https'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const TOKEN=(process.env.BOT_TOKEN||'').trim();
const PORT=+(process.env.PORT||8080);
const WEBAPP=(process.env.WEBAPP_URL||('http://localhost:'+PORT)).trim().replace(/\/+$/,'');
const SECURE=WEBAPP.startsWith('https://');
if(!TOKEN){console.error('❌ Нет BOT_TOKEN. PowerShell: $env:BOT_TOKEN="токен_от_BotFather"; node server.js');process.exit(1)}

const DBF=path.join(__dirname,'sotka-db.json');
const MONTHS=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const season=()=>{const d=new Date();return d.getFullYear()+'-'+d.getMonth()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let db={season:season(),users:{}};
try{db=JSON.parse(fs.readFileSync(DBF,'utf8'))}catch(e){}
if(!db.users)db.users={};
if(db.season!==season()){db.season=season();Object.values(db.users).forEach(u=>u.xp=0)}
let st=null;const save=()=>{clearTimeout(st);st=setTimeout(()=>fs.writeFile(DBF,JSON.stringify(db),()=>{}),250)};
save();
const disp=u=>String(u.username?'@'+u.username:(u.first_name||'Игрок')).slice(0,32);
function upsert(u){
 const id=String(u.id),n=disp(u);
 if(!db.users[id]){db.users[id]={id,name:n,xp:0,runs:0,kb:false};console.log('👤 новый в рейтинге:',n)}
 else db.users[id].name=n;
 save();return db.users[id];
}
const board=()=>Object.values(db.users).sort((a,b)=>b.xp-a.xp||a.name.localeCompare(b.name)).slice(0,100);
function auth(init){try{
 const p=new URLSearchParams(init),h=p.get('hash');if(!h)return null;p.delete('hash');
 const s=[...p.entries()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('\n');
 const sec=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest();
 if(crypto.createHmac('sha256',sec).update(s).digest('hex')!==h)return null;
 if(Date.now()/1000-(+p.get('auth_date')||0)>86400)return null;
 const u=JSON.parse(p.get('user')||'null');return u&&u.id?u:null}catch(e){return null}}

/* ---------- HTTP: сайт + API ---------- */
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const json=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',...cors});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>1e6)req.destroy()});req.on('end',()=>r(b));req.on('error',()=>r(''))});
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
let BOT='';
http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,cors);return res.end()}
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/api/health')return json(res,200,{ok:true,bot:BOT,players:Object.keys(db.users).length,webapp:WEBAPP});
 if(u.pathname==='/api/leaderboard')return json(res,200,{season:db.season,board:board()});
 if(req.method==='POST'&&(u.pathname==='/api/register'||u.pathname==='/api/score')){
  let b={};try{b=JSON.parse(await body(req))}catch(e){}
  const tu=auth(b.initData||'');if(!tu)return json(res,401,{error:'bad initData'});
  const me=upsert(tu);
  if(u.pathname==='/api/score'){me.xp+=Math.max(0,Math.min(1000,Math.round(+b.xp||0)));me.runs++;save()}
  return json(res,200,{me,board:board()});
 }
 const fp=u.pathname==='/'?'/index.html':u.pathname;
 if(!/^\/[\w.-]+$/.test(fp))return json(res,404,{error:'not found'});
 fs.readFile(path.join(__dirname,fp),(e,buf)=>{
  if(e)return json(res,404,{error:'not found'});
  res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream',...cors});res.end(buf);
 });
}).listen(PORT,()=>{console.log('🌐 Сайт и API: http://localhost:'+PORT);console.log('🎮 WEBAPP_URL: '+WEBAPP)});

/* ---------- Telegram ---------- */
function tg(method,payload){return new Promise(resolve=>{
 const data=JSON.stringify(payload||{});
 const req=https.request({host:'api.telegram.org',path:'/bot'+TOKEN+'/'+method,method:'POST',
  headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)},timeout:35000},r=>{
  let b='';r.on('data',c=>b+=c);r.on('end',()=>{try{resolve(JSON.parse(b))}catch(e){resolve({ok:false,description:'bad json'})}});
 });
 req.on('timeout',()=>{req.destroy();resolve({ok:false,description:'timeout'})});
 req.on('error',e=>resolve({ok:false,description:e.message}));
 req.write(data);req.end();
})}
const escH=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const PLAY=SECURE?{text:'🎮 Играть',web_app:{url:WEBAPP}}:{text:'🎮 Открыть игру',url:WEBAPP};
const INLINE={inline_keyboard:[[PLAY],[{text:'🏆 Рейтинг',callback_data:'top'},{text:'🔄 Обновить',callback_data:'top'}]]};
const REPLY={keyboard:[[SECURE?{text:'🎮 Играть',web_app:{url:WEBAPP}}:{text:'🎮 Играть'}],[{text:'🏆 Рейтинг'}]],resize_keyboard:true,is_persistent:true};

function tableText(uid){
 const b=board(),med=['🥇','🥈','🥉'];
 let t='<b>🏆 Рейтинг СОТКИ · сезон '+MONTHS[new Date().getMonth()]+'</b>\n\n';
 if(!b.length)t+='Пока пусто — открой игру и будь первым!';
 else{
  b.slice(0,10).forEach((u,i)=>{t+=(med[i]||(i+1)+'.')+' '+escH(u.name)+' — <b>'+u.xp+'</b> XP\n'});
  const i=b.findIndex(u=>u.id===String(uid));
  if(i>=0)t+='\nТы: <b>#'+(i+1)+'</b> · '+b[i].xp+' XP · забегов: '+b[i].runs;
  t+='\n\nВсего игроков: '+b.length;
 }
 return t+'\n\n🎮 XP за забеги попадает сюда автоматически.';
}
async function sendTable(chat,uid){await tg('sendMessage',{chat_id:chat,text:tableText(uid),parse_mode:'HTML',reply_markup:INLINE,disable_web_page_preview:true})}
async function welcome(chat,uid){
 await tg('sendMessage',{chat_id:chat,parse_mode:'HTML',disable_web_page_preview:true,reply_markup:INLINE,
  text:'<b>СОТКА</b> — игровой тренажёр ОГЭ/ЕГЭ: математика, русский, кибербезопасность, финансы.\n\nТы уже в рейтинге 🏆\nЖми кнопку ниже, набирай XP и поднимайся в таблице.\nКоманды: /top · /rating · /help'});
 const me=db.users[String(uid)];
 if(me&&!me.kb){me.kb=true;save();await tg('sendMessage',{chat_id:chat,text:'Кнопки закреплены под полем ввода 👇',reply_markup:REPLY})}
}
async function onMessage(m){
 if(!m||!m.from||!m.chat)return;
 const text=(m.text||'').trim();
 if(m.chat.type!=='private'){if(/^\/(top|rating|рейтинг)/i.test(text)){upsert(m.from);await sendTable(m.chat.id,m.from.id)}return}
 upsert(m.from);
 if(/^\/start/.test(text)||text==='🎮 Играть')return welcome(m.chat.id,m.from.id);
 if(/^\/(top|rating|рейтинг)/i.test(text)||text==='🏆 Рейтинг')return sendTable(m.chat.id,m.from.id);
 if(/^\/help/.test(text))return tg('sendMessage',{chat_id:m.chat.id,text:'Команды:\n/top или /rating — таблица рейтинга\n🎮 Играть — открыть тренажёр',reply_markup:INLINE});
 await tg('sendMessage',{chat_id:m.chat.id,text:'Я тренажёр СОТКА 🎓 Открывай игру кнопкой ниже или смотри /top',reply_markup:INLINE});
}
async function onCallback(q){
 if(!q||!q.from)return;
 upsert(q.from);
 await tg('answerCallbackQuery',{callback_query_id:q.id});
 if(q.data!=='top')return;
 const chat=q.message&&q.message.chat?q.message.chat.id:q.from.id;
 const txt=tableText(q.from.id);
 if(q.message&&q.message.message_id){
  const r=await tg('editMessageText',{chat_id:chat,message_id:q.message.message_id,text:txt,parse_mode:'HTML',reply_markup:INLINE,disable_web_page_preview:true});
  if(!r.ok&&!/not modified/i.test(r.description||''))await sendTable(chat,q.from.id);
 }else await sendTable(chat,q.from.id);
}
let offset=0,warned409=false;
async function poll(){for(;;){
 const r=await tg('getUpdates',{offset,timeout:25,allowed_updates:['message','callback_query']});
 if(r.ok){for(const u of r.result||[]){offset=u.update_id+1;try{if(u.message)await onMessage(u.message);else if(u.callback_query)await onCallback(u.callback_query)}catch(e){console.error('handler:',e.message)}}continue}
 if(r.error_code===409){
  if(!warned409){warned409=true;console.error('❌ 409: обновления читает кто-то ещё. Закрой второй запущенный node server.js (или другой скрипт с этим токеном). Снимаю webhook и пробую снова.')}
  await tg('deleteWebhook',{});await sleep(5000);continue;
 }
 if(r.error_code===401){console.error('❌ Неверный BOT_TOKEN');process.exit(1)}
 console.error('getUpdates:',r.description||r.error_code);await sleep(2000);
}}
(async()=>{
 await tg('deleteWebhook',{drop_pending_updates:false});
 const me=await tg('getMe');
 if(!me.ok){console.error('❌ getMe:',me.description);process.exit(1)}
 BOT=me.result.username;
 await tg('setMyCommands',{commands:[{command:'start',description:'Открыть игру'},{command:'top',description:'Рейтинг сезона'},{command:'rating',description:'Рейтинг сезона'},{command:'help',description:'Помощь'}]});
 if(SECURE)await tg('setChatMenuButton',{menu_button:{type:'web_app',text:'Играть',web_app:{url:WEBAPP}}});
 else console.log('⚠ WEBAPP_URL не https — Telegram не откроет mini app. Подними туннель и перезапусти с https-адресом.');
 console.log('🤖 Бот @'+BOT+' на связи. Напиши ему /start — кнопки появятся под сообщением.');
 console.log('👥 Игроков в базе: '+Object.keys(db.users).length);
 poll();
})();
process.on('SIGINT',()=>{try{fs.writeFileSync(DBF,JSON.stringify(db))}catch(e){}process.exit(0)});