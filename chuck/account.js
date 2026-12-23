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
const formats={single:'1×1',duo:'2×2',trio:'3×3'};
const command=text=>'<div class="command-line"><code>'+esc(text)+'</code><button data-action="copy-command">Копировать</button></div>';
function guide(){
 const format=new URLSearchParams(location.hash.slice(1)).get('format');
 const selected=Object.hasOwn(formats,format)?format:'duo';
 const links=Object.entries(formats).map(([v,n])=>`<a ${v===selected?'aria-current="page"':''} href="#view=account&amp;format=${v}">${n}</a>`).join('');
 const registration={
  single:'<p>Нажми <strong>«Записаться в 1×1»</strong>. С подтверждённым профилем бот уже знает твой ник и WoT ID. Без привязки заполни данные вручную.</p>',
  duo:'<p>Капитан выбирает напарника в Discord и называет взвод. Напарник открывает «Регистрация и мод» → «Принять». Затем капитан нажимает «Обновить».</p>',
  trio:'<p>Капитан выбирает двух игроков и называет взвод. Оба открывают «Регистрация и мод» → «Принять». Когда согласились все трое, нажми «Обновить».</p>'
 };
 const play=selected==='single'?'Играй в одиночку.':'Выходите в бой одним взводом из '+(selected==='duo'?'двух':'трёх')+' зарегистрированных игроков.';
 return `<div class="join-guide">
  <div class="guide-head"><h2>Как подключиться к турниру</h2>
   <nav class="format-guide" aria-label="Формат участия">${links}</nav>
  </div>
  <div class="cup-actions">
   <a class="button primary" href="https://discord.com/channels/1119307354857541742/1579139733823426561/1584241941384659146" target="_blank" rel="noopener">Открыть регистрацию в Discord ↗</a>
   <a class="button" href="./link.html?format=${selected}">Связать Discord и WoT EU</a>
  </div>
  <p class="guide-intro">В сообщении турнира нажми <strong>«Регистрация и мод» → ${formats[selected]}</strong>. Ссылка открывается для участников сервера. ${config.discordInvite?'<a href="'+esc(config.discordInvite)+'" target="_blank" rel="noopener">Вступить в клуб ↗</a>':''}</p>
  <p class="guide-intro">Привязка нужна один раз. В следующих турнирах бот подставит твой профиль. Также можно ввести WoT ID вручную.</p>
  <ol class="join-steps">
   <li><h3>Подай заявку</h3>${registration[selected]}</li>
   <li><h3>Установи личный мод</h3><p>Когда заявка принята, нажми <strong>«Скачать мой мод»</strong>. Закрой WoT EU и замени старый мод Чака или добавь новый файл <code>.wotmod</code> в папку <code class="mod-path">mods/2.4.2.2/</code></p><p>Каждый игрок скачивает свой файл. Не пересылай его другим участникам.</p></li>
   <li><h3>Подключись в ангаре</h3><p>Запусти WoT EU, сверь аккаунт с заявкой и нажми <strong>«Подключить»</strong>. На активацию есть <strong>60 минут</strong> с момента выдачи файла.</p>
    <p>Если окно скрыто, нажми в ангаре <span class="guide-keys"><kbd>Левый Alt</kbd> + <kbd>F7</kbd></span>.</p><p>Подключение сохранится после перезапуска игры и между раундами.</p></li>
  </ol>
  <div class="guide-ready"><h3>Перед первым боем</h3><p>Сверь формат и лимит боёв. Дождись открытия зачёта. В плей-офф проверь соперника и дождись открытия своей пары. ${play} Когда WoT покажет итоги, проверь очки в разделе «Мои бои» в Discord.</p></div>
  <details><summary>Когда нужно скачать мод заново?</summary>
   <p>Для активации бот должен быть онлайн. Если аккаунт не совпадает с заявкой, проверь профиль WoT EU и сообщи организатору об ошибке.</p>
   <p>Если час на активацию прошёл или изменился адрес бота, снова нажми «Скачать мой мод» и замени файл. Новая выдача отменяет прошлое неиспользованное приглашение в том же формате.</p>
   <p>При смене формата, сервера Discord или после полного сброса турнира сначала проверь регистрацию. Скачай личный мод для нужного зачёта. В игре активен один формат.</p></details>
  <details><summary>Какие роли выдаёт бот в Discord?</summary>
   <p>После регистрации состава ты получишь роль «Чак · участник». Роль «Чак · лидер» получает состав, который вышел на первое место квалификации после зачтённого боя.</p>
   <p>Каждый победитель финала получает роль «Чак · победитель ${formats[selected]}». Она сохраняется при закрытии этапа до полного сброса формата. Если награды нет, попроси организатора проверить роли командой <code>/cup roles</code>.</p></details>
  <details><summary>Помощь и резервное подключение</summary>
   <p>Справка бота в Discord</p>${command('/help_tournament')}
   <p>С личным модом 0.6.11 отдельный установщик и ручная настройка не нужны. Для старого мода запроси файл у бота в Discord</p>${command('/connect mode:'+selected)}
   <p>Положи полученный <code>connection.json</code> в <code>mods/configs/chuck_cup/</code> и перезапусти игру. Этот файл тоже личный.</p></details>
 </div>`;
}
export function account(){if(config.accounts===false)return guide();return '<h2>Кабинет участника</h2><p>Капитан приглашает напарника через Discord. После принятия приглашения оба участника видят состав в команде <code>/team_results</code>.</p>'+(!remote?'<p class="notice">Демо · регистрация и привязка устройства доступны на подключённом стенде.</p>':'')+(config.discordInvite?'<p><a href="'+esc(config.discordInvite)+'">Открыть клуб в Discord ↗</a></p>':'')+(remote?(token()?b('logout','Выйти')+' '+b('profile','Обновить профиль'):'<p>'+b('login','Войти через Discord')+'</p>'):'')+(profile?'<h3>Моя учётная запись</h3><p>'+esc(profile.nickname||'Аккаунт WoT EU ещё не привязан')+' · '+esc(({verified:'Подтверждён',pending:'Ожидает проверки'})[profile.state]||'Доступна заявка')+'</p><label>Ник WoT EU <input id="nickname" maxlength="24"></label> '+b('claim','Запросить проверку')+'<p><a href="https://worldoftanks.eu/en/community/accounts/" target="_blank" rel="noopener">Поиск аккаунта WoT EU ↗</a></p>'+roster()+b('pair','Подключить мод')+' '+b('revoke','Отключить устройства')+'<h3>Личный соло-тест</h3>'+(profile.solo||[]).map(x=>'<p>'+esc(x.points)+' очков · '+esc(x.outcome)+'</p>').join(''):'')+'<p role="status">'+esc(msg)+'</p><details><summary>Команды организатора</summary><p>Регистрация, посев, пауза и разбор спорных результатов доступны организатору в Discord через <code>/cup</code>.</p></details>'}
export async function accountAction(op,mode){try{
 if(op==='login'){const v=encoded(crypto.getRandomValues(new Uint8Array(48)));sessionStorage.setItem('cup-verifier',v);const u=new URL(config.supabase+'/auth/v1/authorize');u.search=new URLSearchParams({provider:'discord',redirect_to:location.origin+location.pathname+'?source=service',code_challenge:encoded(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),code_challenge_method:'s256'});location.assign(u);return}
 if(op==='logout'){await fetch(config.supabase+'/auth/v1/logout',{method:'POST',headers:{apikey:config.publishableKey,authorization:'Bearer '+token()}}).catch(()=>{});sessionStorage.removeItem('cup-session');profile=null;msg='Вы вышли';return}
 if(op==='profile'){await loadProfile();msg='Профиль обновлён';return}
 const enabled=op==='allow';if(op==='allow'||op==='hide')op='consent';
 const input=id=>document.getElementById(id)?.value?.trim();
 const nickname=input('nickname'),name=input('team-name'),partner=input('partner'),invite=input('invite');const r=await fetch(cloud+'/me/'+op,{method:'POST',headers:{authorization:'Bearer '+token(),'Content-Type':'application/json'},body:JSON.stringify({mode,nickname,name,partner,invite,enabled})});const data=await r.json();if(!r.ok)throw Error(data.error||'Ошибка запроса');if(data.invite){const u=new URL(location.origin+location.pathname);u.searchParams.set('source','service');u.searchParams.set('invite',data.invite);u.hash='view=account';inviteLink=u.href}
 if(op==='join')sessionStorage.removeItem('cup-invite');msg=data.code?'Код на 5 минут · '+data.code:'Изменения сохранены';await loadProfile()
 }catch(err){msg=err.message}}
