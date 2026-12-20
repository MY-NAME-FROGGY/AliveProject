import {config} from './config.js';

const $=id=>document.getElementById(id);
const nav=document.querySelector('nav');
const params=new URLSearchParams(location.search);
const page=location.origin+location.pathname;
history.replaceState(null,'',page);
const key='chuck-link:';
const take=name=>{const value=sessionStorage.getItem(key+name);sessionStorage.removeItem(key+name);return value};
const save=(name,value)=>sessionStorage.setItem(key+name,value);
const backButton=document.getElementById('back');
if(backButton&&document.referrer.startsWith(location.origin+'/chuck/')&&history.length>1){
  backButton.onclick=ev=>{ev.preventDefault();history.back()};
}
const format=params.get('format')||sessionStorage.getItem(key+'format');
const back='./#view=account'+(['single','duo','trio'].includes(format)?'&format='+format:'');
if(params.has('format'))save('format',format);
document.querySelector('footer a').href=back;
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
// Keep only the Supabase session for this tab. The WG token stays in memory.
let session=sessionStorage.getItem(key+'session'), discord, profile, candidate;
function bookmark(id){
  try{
    if(/^p-[a-f0-9]{20}$/.test(id||''))localStorage.setItem('chuck-cup:public-player:v1',id);
    else localStorage.removeItem('chuck-cup:public-player:v1');
  }catch{}
}
function forgetSession(){
  bookmark(null);
  for(const name of ['session','state','pkce'])sessionStorage.removeItem(key+name);
  session=discord=profile=candidate=null;
  for(const id of ['one','two'])$(id).className='';
  $('one').textContent='1';$('two').textContent='2';
  $('discord').textContent='Войди с аккаунтом участника';
  $('wot').textContent='Подтверди аккаунт через Wargaming';
}
function buttons(...entries){
  nav.replaceChildren();
  for(const [text,fn] of entries){
    const button=document.createElement('button');
    button.textContent=text;
    button.onclick=async()=>{
      for(const b of nav.children)b.disabled=true;
      $('status').textContent='Подождите…';
      try{await fn()}catch(err){failure(err)}
    };
    nav.append(button);
  }
}
const loginButton=['Войти через Discord',login];
async function login(){
  forgetSession();
  const verifier=encode(crypto.getRandomValues(new Uint8Array(48)));
  save('pkce',verifier);
  const u=new URL(config.supabase+'/auth/v1/authorize');
  u.search=new URLSearchParams({provider:'discord',redirect_to:page,
    code_challenge:encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))),
    code_challenge_method:'s256'});
  location.assign(u);
}
async function api(op,body={}){
  const r=await fetch(config.supabase+'/functions/v1/cup-link/'+op,{method:'POST',
    headers:{authorization:'Bearer '+session,'Content-Type':'application/json'},
    body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  const data=await r.json();
  if(!r.ok)throw Error(r.status===401?'login':data.error);
  return data;
}
function failure(err){
  candidate=null;
  if(err.message==='login')forgetSession();
  $('status').textContent=({login:'Вход истёк или отменён. Попробуй снова.',
    changed:'Аккаунт изменился. Начни заново в этой вкладке.',
    wg_denied:'Вход в Wargaming истёк или отменён.',
    wg_start:'Wargaming не открыл вход. Попроси организатора проверить настройки приложения и разрешённые IP.',
    wrong_account:'Данные аккаунта не совпали с ответом WoT EU.',
    already_linked:'Один из аккаунтов уже связан. Для замены сначала отвяжи его в исходном профиле.',
    not_configured:'Привязка ещё не включена. Пока используй регистрацию в Discord.'})[err.message]||
    'Не удалось проверить профиль. Повтори вход и проверь состояние привязки.';
  if(session && discord && !profile && ['wg_start','wg_denied','not_configured','unavailable'].includes(err.message)){
    $('wot').textContent='Войди на сайте Wargaming';
    buttons(['Войти через Wargaming',start],['Выйти',logout]);
  }else if(session){
    buttons(['Проверить профиль',refreshProfile],['Выйти',logout]);
  }else buttons(loginButton,['Закрыть',leave]);
}
function leave(){location.replace(back)}
async function logout(){
  const previous=session;
  forgetSession();
  if(previous)await fetch(config.supabase+'/auth/v1/logout?scope=local',{method:'POST',
    headers:{apikey:config.publishableKey,authorization:'Bearer '+previous},signal:AbortSignal.timeout(3000)}).catch(()=>{});
  await checkReady();
}
async function checkReady(){
  try{
    const r=await fetch(config.supabase+'/functions/v1/cup-link/status',
      {cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!r.ok)throw Error();
    if((await r.json()).ready===true){
      $('status').textContent=params.has('error')?'Вход отменён. Попробуй ещё раз.':'';
      buttons(loginButton);
      return;
    }
    $('status').textContent='Привязка через Wargaming пока не включена. Подать заявку можно в Discord через «Регистрация и мод» с ID или ссылкой на профиль WoT EU.';
  }catch{
    $('status').textContent='Сервис привязки временно недоступен. Попробуй ещё раз или зарегистрируйся в Discord.';
  }
  buttons(['К инструкции',leave],['Проверить ещё раз',checkReady]);
}
async function start(){
  const {state,url}=await api('start');
  const target=new URL(url);
  if(!['https://eu.wargaming.net','https://wargaming.net','https://worldoftanks.eu'].includes(target.origin)
     ||target.username||target.password)throw Error('changed');
  save('state',state);
  location.assign(url);
}
function display(){
  bookmark(profile?.player);
  $('one').className='done';$('one').textContent='✓';
  $('discord').textContent=discord.name+' · '+discord.id;
  const wot=profile||candidate;
  $('wot').textContent=wot?wot.nickname+' · '+wot.account:'Войди на сайте Wargaming';
  $('two').className=profile?'done':'';
  $('two').textContent=profile?'✓':'2';
  if(profile){
    $('status').textContent='Профиль связан. В Discord открой «Регистрация и мод» → «Обновить».';
    buttons(['Моя статистика',()=>location.assign('./#view=career')],['К участию',leave],['Выйти',logout],['Отвязать',()=>{
      $('status').textContent='Удалить облачную привязку? Текущие заявки, очки и локально сохранённый ID останутся.';
      buttons(['Отмена',display],['Удалить привязку',async()=>{
        await api('unlink',{account:profile.account});profile=null;display();
        $('status').textContent='Облачная привязка удалена.';
      }]);
    }]);
  }else if(candidate){
    $('status').textContent='Оба аккаунта твои? Проверь ник и номер перед сохранением.';
    buttons(['Связать аккаунты',async()=>{
      const result=await api('confirm',{...candidate,discord:discord.id});
      candidate=null;profile=result.profile;await refreshProfile();
    }],['Отмена',leave]);
  }else{
    $('status').textContent='';buttons(['Войти через Wargaming',start],['Сменить Discord',logout]);
  }
}
async function init(){
  if(config.discordInvite?.startsWith('https://discord.gg/')){
    $('club').hidden=false;$('club').href=config.discordInvite;
  }
  const verifier=take('pkce'),state=take('state');
  if(params.has('code')&&verifier){
    const res=await fetch(config.supabase+'/auth/v1/token?grant_type=pkce',{method:'POST',
      headers:{apikey:config.publishableKey,'content-type':'application/json'},
      body:JSON.stringify({auth_code:params.get('code'),code_verifier:verifier})});
    if(!res.ok)throw Error('login');
    session=(await res.json()).access_token;
    if(!session)throw Error('login');
    save('session',session);
  }else if(params.has('flow')){
    if(!state||params.get('flow')!==state||!session)throw Error('changed');
    if(params.get('status')!=='ok'||!params.get('access_token'))throw Error('wg_denied');
    candidate={token:params.get('access_token'),account:params.get('account_id'),nickname:params.get('nickname')};
    params.delete('access_token');
  }else if(!session){
    await checkReady();return;
  }
  await refreshProfile();
}
async function refreshProfile(){
  ({discord,profile}=await api('me'));
  if(profile)candidate=null;
  display();
}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
init().catch(failure);
