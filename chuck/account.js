import { config } from './config.js';
import { cloud,remote } from './provider.js';
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
let profile=null,msg='',inviteLink='';
const invite=new URL(location.href).searchParams.get('invite')||sessionStorage.getItem('cup-invite')||'';
if(invite)sessionStorage.setItem('cup-invite',invite);
const b=(op,text)=>'<button data-action="account-'+op+'">'+text+'</button>';
const token=()=>sessionStorage.getItem('cup-session');
function encoded(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function loadProfile(){const r=await fetch(cloud+'/me',{headers:{authorization:'Bearer '+token()}});if(r.status===401){sessionStorage.removeItem('cup-session');throw Error('Сессия истекла. Войдите снова.')}if(!r.ok)throw Error('Кабинет ожидает подключения турнирного бота.');profile=await r.json()}
const loc=new URL(location.href);
if(loc.searchParams.has('code')&&sessionStorage.getItem('cup-verifier')){
 try{const r=await fetch(config.supabase+'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({auth_code:loc.searchParams.get('code'),code_verifier:sessionStorage.getItem('cup-verifier')})});if(!r.ok)throw Error();sessionStorage.setItem('cup-session',(await r.json()).access_token);await loadProfile()}catch{msg='Вход требует настроенного Discord и подключённого бота.'}
 sessionStorage.removeItem('cup-verifier');loc.searchParams.delete('code');loc.hash='view=account';history.replaceState(null,'',loc);
}else if(token()){try{await loadProfile()}catch(err){msg=err.message}}
function roster(){
 const mine=(profile.teams||[]).map(t=>esc(t.name)+' · '+esc(t.mode)).join(', ');
 const duo=(profile.teams||[]).some(t=>t.mode==='duo');
 return '<h3>Мой взвод</h3><p>'+(mine||'Взвод ещё не зарегистрирован')+(duo?' · дуо готово к зачёту':'')+'</p>'+
 '<label>Название <input id="team-name" maxlength="32"></label> <label>Discord ID напарника <input id="partner" inputmode="numeric"></label> '+b('invite','Создать приглашение')+
 '<p><label>Приглашение <input id="invite" value="'+esc(invite)+'"></label> '+b('join','Вступить во взвод')+'</p>'+
 (inviteLink?'<p>Ссылка для напарника <input aria-label="Ссылка приглашения" readonly value="'+esc(inviteLink)+'"></p>':'')+
 '<h3>Боевая трансляция</h3>'+b('allow','Разрешить мои показатели')+' '+b('hide','Скрыть мои показатели');
}
export function account(){if(config.accounts===false)return '<h2>Участие в турнире</h2><p>Регистрация, состав взвода и подключение мода доступны через действующего бота в Discord.</p><p><code>/help_tournament</code> · <code>/connect mode:single</code> · <code>/connect mode:duo</code></p>';return '<h2>Кабинет участника</h2><p>Капитан приглашает напарника через Discord. После принятия приглашения оба участника видят состав в команде <code>/team_results</code>.</p>'+(!remote?'<p class="notice">Демо · регистрация и привязка устройства доступны на подключённом стенде.</p>':'')+(config.discordInvite?'<p><a href="'+esc(config.discordInvite)+'">Открыть клуб в Discord ↗</a></p>':'')+(remote?(token()?b('logout','Выйти')+' '+b('profile','Обновить профиль'):'<p>'+b('login','Войти через Discord')+'</p>'):'')+(profile?'<h3>Моя учётная запись</h3><p>'+esc(profile.nickname||'Аккаунт WoT EU ещё не привязан')+' · '+esc(({verified:'Подтверждён',pending:'Ожидает проверки'})[profile.state]||'Доступна заявка')+'</p><label>Ник WoT EU <input id="nickname" maxlength="24"></label> '+b('claim','Запросить проверку')+'<p><a href="https://worldoftanks.eu/en/community/accounts/" target="_blank" rel="noopener">Поиск аккаунта WoT EU ↗</a></p>'+roster()+b('pair','Подключить мод')+' '+b('revoke','Отключить устройства')+'<h3>Личный соло-тест</h3>'+(profile.solo||[]).map(x=>'<p>'+esc(x.points)+' очков · '+esc(x.outcome)+'</p>').join(''):'')+'<p role="status">'+esc(msg)+'</p><details><summary>Команды организатора</summary><p>Регистрация, посев, пауза и разбор спорных результатов доступны организатору в Discord через <code>/cup</code>.</p></details>'}
export async function accountAction(op,mode){try{
 if(op==='login'){const v=encoded(crypto.getRandomValues(new Uint8Array(48)));sessionStorage.setItem('cup-verifier',v);const u=new URL(config.supabase+'/auth/v1/authorize');u.search=new URLSearchParams({provider:'discord',redirect_to:location.origin+location.pathname+'?source=service',code_challenge:encoded(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),code_challenge_method:'s256'});location.assign(u);return}
 if(op==='logout'){await fetch(config.supabase+'/auth/v1/logout',{method:'POST',headers:{apikey:config.publishableKey,authorization:'Bearer '+token()}}).catch(()=>{});sessionStorage.removeItem('cup-session');profile=null;msg='Вы вышли';return}
 if(op==='profile'){await loadProfile();msg='Профиль обновлён';return}
 const enabled=op==='allow';if(op==='allow'||op==='hide')op='consent';
 const input=id=>document.getElementById(id)?.value?.trim();
 const nickname=input('nickname'),name=input('team-name'),partner=input('partner'),invite=input('invite');const r=await fetch(cloud+'/me/'+op,{method:'POST',headers:{authorization:'Bearer '+token(),'Content-Type':'application/json'},body:JSON.stringify({mode,nickname,name,partner,invite,enabled})});const data=await r.json();if(!r.ok)throw Error(data.error||'Ошибка запроса');if(data.invite){const u=new URL(location.origin+location.pathname);u.searchParams.set('source','service');u.searchParams.set('invite',data.invite);u.hash='view=account';inviteLink=u.href}
 if(op==='join')sessionStorage.removeItem('cup-invite');msg=data.code?'Код на 5 минут · '+data.code:'Изменения сохранены';await loadProfile()
 }catch(err){msg=err.message}}
