import { Provider,remote } from './provider.js';
import { account,accountAction } from './account.js';
import { config } from './config.js';
const $=s=>document.querySelector(s),root=$('#app');
const provider=new Provider(render);
let q,s,teams,players,gameList,series,view;
const menu={air:'Эфир',bracket:'Сетка',ranking:'Квалификация',battles:'Бои',archive:'Архив',rules:'Регламент'};
const titles={...menu,series:'Серия',team:'Состав',player:'Участник',battle:'Зачтённый бой',account:'Кабинет',obs:'Табло'};
const states={running:'Идёт серия',waiting:'Ожидаем победителя',done:'Завершена',tie:'Решение судьи',bye:'Свободный слот',closed:'Завершён',paused:'Пауза'};
const outcomes={win:'Победа',draw:'Ничья',loss:'Поражение'};
const modes={single:'1×1',duo:'2×2',trio:'3×3'};
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':Number(v).toLocaleString('ru-RU');
const time=v=>v?new Date(v).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'—';
const date=v=>v?new Date(v).toLocaleString('ru-RU',{timeZoneName:'short'}):'Без ограничения';
const fmt=id=>modes[id.split('.')[1]]||'';
function url(v,fields={}){return '#'+new URLSearchParams({stage:provider.id||'chuck.single.1',view:v,...fields}).toString()}
const a=(v,label,fields={},cls='')=>'<a class="'+cls+'" href="'+e(url(v,fields))+'">'+e(label)+'</a>';
const empty=msg=>'<p class="empty">'+e(msg)+'</p>';
const opt=(v,label,sel)=>'<option value="'+e(v)+'" '+(v===sel?'selected':'')+'>'+e(label)+'</option>';
const btn=(action,label,cls='')=>'<button class="'+cls+'" data-action="'+action+'">'+e(label)+'</button>';
const teamName=id=>teams.get(id)?.name||'Ожидается состав';
const tn=id=>id?a('team',teamName(id),{id}):'Ожидается состав';
const pn=id=>a('player',players.get(id)?.name||'Участник',{id});
const roundName=i=>['Финал','Полуфинал','Четвертьфинал','1/8 финала'][s.rounds.length-i]||'Раунд '+i;
const matchState=m=>provider.paused||s.state==='paused'?'Пауза':m.state==='running'&&s.ends&&Date.parse(s.ends)<Date.now()?'Дедлайн истёк':states[m.state]||m.state;
function badge(name,cl=''){return '<span class="tag '+cl+'">'+e(name)+'</span>'}
function crest(i){return '<span class="crest c'+i+'" aria-hidden="true"><i></i></span>'}
function board(m){
  if(!m)return '<article class="panel"><h2>Квалификация</h2>'+ranking(false)+'</article>';
  return '<article class="scoreboard"><header><span>'+e(roundName(m.round))+' <b> / </b> Серия '+m.index+'</span>'+badge(matchState(m),'dark')+'</header><div class="duel">'+m.sides.map((x,i)=>'<div class="side side'+i+'">'+crest(i)+'<h2>'+(x.bye?'Свободный слот':tn(x.team))+'</h2><strong class="score">'+num(x.total)+'</strong><span>очков</span><div class="ticks" aria-hidden="true">'+Array.from({length:Math.min(15,m.limit)},(_,j)=>'<i class="'+(j<x.games?'on':'')+'"></i>').join('')+'</div><small>'+x.games+'/'+m.limit+' боёв · '+x.wins+' поб.</small></div>').join('<span class="vs">VS</span>')+'</div><footer><span>'+(m.winner?'Победитель · '+tn(m.winner):'До '+m.limit+' боёв на сторону')+'</span>'+a('series','Открыть серию ↗',{id:m.id})+'</footer></article>'
}
function battleRows(rows){if(!rows.length)return empty('Здесь появится первый принятый бой.');return '<div class="feed">'+rows.map(b=>'<a class="battle-row" href="'+e(url('battle',{id:b.id}))+'"><span class="result-icon '+e(b.outcome)+'">'+({win:'↗',loss:'↘',draw:'＝'}[b.outcome]||'•')+'</span><span><strong>'+e(b.map||'Карта неизвестна')+'</strong><small>'+e(teamName(b.team))+' · '+e(outcomes[b.outcome]||'Итог')+'</small>'+b.members.map(m=>'<small class="contrib">'+e(players.get(m.player)?.name||'Участник')+' · '+e(m.tank||'—')+' · '+num(m.damage)+' ур. · '+num(m.kills)+' фр.</small>').join('')+'</span><b>'+num(b.points)+' <small>очк.</small></b><small>'+time(b.accepted)+'</small></a>').join('')+'</div>'}
function sim(){
 const frames=provider.frames.get(provider.id);if(!frames||frames.length<2)return '';
 const i=provider.index,labels=['Обе стороны готовы','Первый бой принят','Дубль отчёта · счёт сохранён','Соперник ответил','Второй бой первой стороны','Второй бой второй стороны','Первый состав закончил','Победитель определён'];
 return '<section class="sim"><div class="sim-title"><span class="lamp"></span><strong>Демонстрация серии</strong><small>Шаг '+(i+1)+' из '+frames.length+'</small></div><p>'+e(provider.paused?'Этап приостановлен':labels[i])+'</p><div>'+btn('play',provider.playing?'Ⅱ Стоп':'▶ Проиграть','primary')+btn('next','Следующий отчёт →')+btn('reset','Сначала')+btn('pause',provider.paused?'Возобновить этап':'Пауза этапа')+'</div></section>'
}
function telemetry(id){
 const t=(s.telemetry||[]).filter(x=>x.team===id).sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated))[0];if(!t)return '<div class="tele"><b>'+e(teamName(id))+'</b><small>Телеметрия отсутствует</small></div>';
 const fresh=Date.now()-Date.parse(t.updated)<10000;
 return '<div class="tele"><b>'+e(teamName(id))+'</b>'+badge(fresh?'В эфире':'Нет свежих данных')+(fresh?(t.members||[]).map(x=>'<small>'+e(players.get(x.player)?.name)+' · '+(Date.now()-Date.parse(x.updated)>=10000?'Нет свежих данных':'HP '+num(x.hp)+' · '+(x.destroyed===true?'Уничтожен':num(x.points)+' предв. очк.'))+'</small>').join(''):'')+'</div>'
}
function air(m,obs=false){
 const recent='<section class="panel"><div class="panel-title"><h2>Последние бои</h2>'+a('battles','Все →')+'</div>'+battleRows(gameList.filter(b=>!obs||!m||b.series===m.id).slice(0,4))+'</section>';
 const grid='<section class="panel"><div class="panel-title"><h2>Турнирная сетка</h2>'+a('bracket','Вся сетка →')+'</div>'+bracket(true)+'</section>';
 const tele='<section class="panel"><h2>Состояние участников</h2>'+(m?m.sides.filter(x=>x.team).map(x=>telemetry(x.team)).join(''):empty('Этап квалификации'))+'</section>';
 return '<div class="broadcast"><div class="stack">'+board(m)+(obs?'':sim()+grid)+'</div><aside class="stack">'+recent+(obs?'':tele)+'</aside></div>'+(obs?bracket(true):'')
}
function matchCard(m){return '<a class="match" href="'+e(url('series',{id:m.id}))+'"><small>'+e(matchState(m))+'</small>'+m.sides.map(t=>'<span class="'+(t.team&&t.team===m.winner?'winner':'')+'"><b>'+e(t.bye?'Свободный слот':teamName(t.team))+'</b><em>'+t.games+'/'+m.limit+'</em><strong>'+num(t.total)+'</strong></span>').join('')+'</a>'}
function bracket(compact=false){if(!s.rounds.length)return empty('Сетка ещё не посеяна.');const chosen=Math.min(s.rounds.length,Math.max(1,Number(q.get('round'))||1));return (!compact&&s.rounds.length>1?'<label class="mobile-round">Раунд <select data-filter="round">'+s.rounds.map((_,i)=>opt(String(i+1),roundName(i+1),String(chosen))).join('')+'</select></label>':'')+'<div class="bracket '+(compact?'compact':'')+'">'+s.rounds.map((r,i)=>'<section class="round '+(chosen===i+1?'chosen':'')+'"><h3>'+roundName(i+1)+'</h3><div>'+r.map(matchCard).join('')+'</div></section>').join('')+'</div>'+(!compact?'<details><summary>Текстовая сетка</summary>'+s.rounds.map((r,i)=>'<p>'+roundName(i+1)+'</p><ul>'+r.map(m=>'<li>'+a('series',m.sides.map(x=>(x.bye?'Свободный слот':teamName(x.team))+' '+x.total+' ('+x.games+'/'+m.limit+')').join(' — ')+' · '+matchState(m),{id:m.id})+'</li>').join('')+'</ul>').join('')+'</details>':'')}
function search(){return '<input type="search" data-filter="search" value="'+e(q.get('search')||'')+'" placeholder="Поиск" aria-label="Поиск">'}
function ranking(filters=true){
 const rows=s.standings.filter(r=>!filters||r.name.toLowerCase().includes((q.get('search')||'').toLowerCase()));
 const sort=q.get('sort')||'rank';if(filters&&['total','damage','wins','games'].includes(sort))rows.sort((a,b)=>b[sort]-a[sort]);
 return (filters?'<div class="filters">'+search()+'<select aria-label="Сортировка" data-filter="sort">'+Object.entries({rank:'По месту',total:'По очкам',damage:'По урону',wins:'По победам',games:'По боям'}).map(([v,n])=>opt(v,n,sort)).join('')+'</select></div>':'')+'<div class="scroll"><table><thead><tr><th>Место</th><th>Состав</th><th>Очки</th><th>Бои</th><th>Победы</th><th>Урон</th><th>Ср. урон</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.rank+(s.standings.filter(other=>other.rank===r.rank).length>1?' =':'')+'</td><td>'+tn(r.team)+'</td><td>'+num(r.total)+'</td><td>'+r.games+'/'+s.rules.limit+'</td><td>'+r.wins+'</td><td>'+num(r.damage)+'</td><td>'+num(r.games?Math.round(r.damage/r.games):null)+'</td></tr>').join('')+'</tbody></table></div>'
}
function battles(){const team=q.get('team')||'',outcome=q.get('outcome')||'',term=(q.get('search')||'').toLowerCase(),rows=gameList.filter(b=>(!team||b.team===team)&&(!outcome||b.outcome===outcome)&&[b.map,teamName(b.team),...b.members.map(m=>players.get(m.player)?.name)].join(' ').toLowerCase().includes(term)),n=Math.max(1,Math.min(Math.ceil(rows.length/10),Number(q.get('page'))||1));
 const link=p=>a('battles',String(p),{team,outcome,search:term,page:p},p===n?'current':'');
 return '<div class="filters">'+search()+'<select aria-label="Состав" data-filter="team">'+opt('','Все составы',team)+s.teams.map(t=>opt(t.id,t.name,team)).join('')+'</select><select aria-label="Исход" data-filter="outcome">'+opt('','Все исходы',outcome)+Object.entries(outcomes).map(([v,n])=>opt(v,n,outcome)).join('')+'</select></div>'+battleRows(rows.slice((n-1)*10,n*10))+'<nav class="pages">'+Array.from({length:Math.ceil(rows.length/10)},(_,i)=>link(i+1)).join(' ')+'</nav>'
}
function stats(items){return '<dl class="stats">'+items.map(([k,v])=>'<div><dt>'+e(k)+'</dt><dd>'+e(v)+'</dd></div>').join('')+'</dl>'}
function detail(){
 const id=q.get('id');if(view==='battle'){const b=s.battles.find(x=>x.id===id);if(!b)return empty('Бой не найден на этом этапе.');
 return '<h2>'+e(b.map||'Карта неизвестна')+'</h2>'+badge(outcomes[b.outcome]||'Принят')+' · '+tn(b.team)+stats([['Очки',num(b.points)],['Урон',num(b.damage)],['Фраги',num(b.kills)]])+'<p>Начало боя · '+date(b.started)+'</p><p>Принят в зачёт · '+(b.accepted?date(b.accepted):'время неизвестно')+'</p><h3>Вклад участников</h3>'+b.members.map(m=>'<p>'+(m.player?pn(m.player):'Участник взвода')+' · '+e(m.tank||'Техника неизвестна')+' · '+num(m.damage)+' урона · '+num(m.kills)+' фр.</p>').join('')+(b.series?a('series','Перейти к серии →',{id:b.series}):'Квалификация')}
 if(view==='series'){const m=series.find(x=>x.id===id);return m?board(m)+m.sides.filter(x=>x.team).map(x=>'<h3>'+tn(x.team)+'</h3>'+battleRows(gameList.filter(b=>b.series===id&&b.team===x.team))).join(''):empty('Пара не найдена на этом этапе.')}
 const t=teams.get(id),p=players.get(id);
 if(view==='team'&&t){const bs=s.battles.filter(b=>b.team===id);let total=0;const points=[0,...bs.map(b=>total+=b.points)];return '<h2>'+e(t.name)+'</h2><p>'+t.players.map(pn).join(' · ')+'</p><h3>Накопленные очки этапа</h3><div class="graph" role="img" aria-label="'+e(points.join(' → '))+'">'+points.map(x=>'<div title="'+num(x)+'" style="height:'+Math.max(2,100*x/Math.max(1,...points))+'%"></div>').join('')+'</div><p>'+num(total)+' очков · '+bs.length+' боёв</p>'+s.standings.filter(r=>r.team===id).map(r=>'<p>Квалификация · место '+r.rank+' · '+num(r.total)+' очков</p>').join('')+series.filter(m=>m.sides.some(x=>x.team===id)).map(matchCard).join('')+'<h3>Бои состава</h3>'+battleRows([...bs].reverse())}
 if(view==='player'&&p){const bs=gameList.filter(b=>b.members.some(m=>m.player===id));const ms=bs.flatMap(b=>b.members.filter(m=>m.player===id));return '<h2>'+e(p.name)+'</h2><p>'+s.teams.filter(t=>t.players.includes(id)).map(t=>tn(t.id)).join(' · ')+'</p>'+stats([['Зачтённые бои',bs.length],['Урон',num(ms.reduce((a,m)=>a+m.damage,0))],['Фраги',num(ms.reduce((a,m)=>a+m.kills,0))]])+battleRows(bs)}
 return empty('Запись на этом этапе не найдена.')
}
function rules(){const r=s.rules;return '<h2>'+e(s.title)+'</h2><p class="formula">⌊урон × '+r.damage_percent+'%⌋ + фраги × '+num(r.frag)+' + бонус за исход</p>'+stats([['Победа',num(r.win)],['Ничья',num(r.draw)],['Поражение',num(r.loss)]])+'<p>Бонус за исход начисляется составу один раз. В зачёт идут случайные бои зарегистрированного состава.</p><p>Квалификация · '+r.limit+' боёв. Уровни '+r.min_tier+'–'+r.max_tier+'. Минимальный урон · '+r.min_damage+'. Допустимые режимы · '+e(r.gameplay.join(', '))+' (0 — стандартный).</p><p>При равенстве · '+e(({wins_damage:'победы, затем урон',damage:'урон',shared:'общее место'})[r.tie]||r.tie)+'. При полном равенстве в серии решение принимает организатор.</p>'+s.rounds.map((rnd,i)=>'<p>'+roundName(i+1)+' · по '+rnd[0].limit+' боёв</p>').join('')+'<p>Старт · '+(s.starts?date(s.starts):'открыт организатором')+'<br>Дедлайн · '+date(s.ends)+'</p><h3>Команды в Discord</h3>'+['/help_tournament','/connect mode:single','/connect mode:duo','/bracket','/team_results'].map(x=>'<code>'+x+'</code>').join(' ')}
function currentStage(mode,tournament){
 return provider.stages.filter(row=>(!tournament||row.id.startsWith(tournament+'.'))&&row.id.split('.')[1]===mode)
  .sort((a,b)=>Number(a.state==='closed')-Number(b.state==='closed')||Number(b.id.split('.')[2])-Number(a.id.split('.')[2]))[0];
}
function stageSelect(){return '<label class="stage-select">Этап <select id="stage">'+provider.stages.map(t=>opt(t.id,fmt(t.id)+' · '+t.title+' · '+t.id.split('.')[2],provider.id)).join('')+'</select></label>'}
function render(){
 if(!provider.current){root.innerHTML='<main><h1>Турнир Чака</h1><p>'+e(provider.status)+'</p>'+btn('reload','Повторить подключение')+'</main>';return}
 const focus=document.activeElement?.dataset?.filter,caret=focus==='search'?document.activeElement.selectionStart:null;
 s=provider.current;q=new URLSearchParams(location.hash.slice(1));view=q.get('view')||'air';teams=new Map(s.teams.map(t=>[t.id,t]));players=new Map(s.players.map(p=>[p.id,p]));series=s.rounds.flat();gameList=[...s.battles].reverse();const m=series.find(m=>m.id===q.get('id'))||series.find(m=>['running','tie','paused'].includes(m.state))||series.at(-1);
 const nav=Object.entries(menu).map(([k,n])=>a(k,n,{},view===k?'active':'')).join('');
 const demo=s.demo?badge('ДЕМО','demo'):'';
 document.body.classList.toggle('transparent',view==='obs'&&q.get('bg')==='transparent');
 document.body.style.setProperty('--obs-scale',String(Math.max(.5,Math.min(1.5,Number(q.get('scale'))||1))));
 const sidebar='<aside class="rail"><a class="brand" href="'+url('air')+'"><img src="./mark.svg" alt=""><span>ТУРНИР <b>ЧАКА</b></span></a><nav>'+Object.entries(menu).map(([k,n],i)=>'<a class="'+(view===k?'active':'')+'" href="'+url(k)+'"><span aria-hidden="true">'+['◉','⌘','≡','▤','▣','§'][i]+'</span>'+n+'</a>').join('')+'</nav><div>'+a('account','◯　Кабинет участника')+'</div></aside>';
 const toolbar='<div class="toolbar"><span>Клубный турнир <i>/</i> World of Tanks EU</span><div class="toolbar-status"><small>Обновлено '+time(s.updated)+'</small>'+demo+'</div></div>';
 const top='<div class="heading"><div><div class="eyebrow"><span></span> WORLD OF TANKS EU</div><h1>'+e(view==='air'?'Турнирный эфир':titles[view]||'Турнир')+'</h1></div><div class="tools">'+(view==='air'||view==='series'?a('obs','▣　Табло OBS',m?{id:m.id}:{},'button'):'')+btn('copy','Ссылка ↗')+'</div></div>';
 const modesBar='<div class="switches"><div class="modes">'+Object.entries(modes).map(([v,n])=>{const target=currentStage(v,s.tournament)||(!config.tournament&&currentStage(v));return target?a(['air','bracket','ranking','battles','rules'].includes(view)?view:'air',n,{stage:target.id},v===s.mode?'selected':''):''}).join('')+'</div>'+stageSelect()+'</div>';
 let body=view==='air'||view==='obs'?air(m,view==='obs'):view==='bracket'?bracket():view==='ranking'?ranking():view==='battles'?battles():view==='rules'?rules():view==='account'?account():view==='archive'?provider.stages.filter(t=>t.state==='closed').map(t=>'<article class="archive">'+badge('Завершён')+'<h2>'+e(t.title)+'</h2>'+a('air','Результаты и победитель →',{stage:t.id})+' · '+a('bracket','Сетка',{stage:t.id})+' · '+a('battles','Бои',{stage:t.id})+' · '+a('ranking','Таблица',{stage:t.id})+' · '+a('rules','Регламент',{stage:t.id})+'</article>').join('')||empty('Завершённых этапов пока нет.'):detail();
 const footer='<footer class="status"><span>● '+e(provider.status)+'</span><span>Обновлено '+time(s.updated)+' · '+e(Intl.DateTimeFormat().resolvedOptions().timeZone)+'</span></footer>';
 root.innerHTML=view==='obs'?'<main class="obs"><header><h2>'+e(s.title)+' · '+modes[s.mode]+'</h2>'+demo+btn('fullscreen','Полный экран')+'</header>'+body+footer+'</main>':sidebar+'<div class="shell">'+toolbar+'<nav class="mobile">'+nav+a('account','Кабинет')+'</nav><main id="content">'+top+modesBar+(view==='air'?body:'<section class="panel page">'+body+'</section>')+footer+'</main></div>';
 document.title=(titles[view]||'Турнир')+' · Турнир Чака';if(focus){const f=document.querySelector('[data-filter="'+CSS.escape(focus)+'"]');f?.focus();if(caret!=null)f?.setSelectionRange(caret,caret)}
}
async function route(){const params=new URLSearchParams(location.hash.slice(1)),id=params.get('stage')||(config.tournament?currentStage(config.preferredMode||'single',config.tournament)?.id:provider.stages.find(t=>t.id==='chuck.single.1')?.id)||provider.stages[0]?.id;
 if(!id){root.innerHTML='<main><h1>Турнир Чака</h1><p>Ожидаем публикацию этапа организатором.</p>'+btn('reload','Проверить снова')+'</main>';return}
 if(!provider.stages.some(t=>t.id===id)){root.innerHTML='<main><h1>Этап не найден</h1><a href="#">К турниру</a></main>';return}await provider.select(id);render()}
function filter(el){if(!el.dataset.filter)return;const p=new URLSearchParams(location.hash.slice(1));p.set('view',view);p.set('stage',s.id);p.delete('page');if(el.value)p.set(el.dataset.filter,el.value);else p.delete(el.dataset.filter);history.replaceState(null,'','#'+p);render()}
root.oninput=ev=>{if(ev.target.type==='search')filter(ev.target)};
root.onchange=ev=>{if(ev.target.id==='stage')location.hash=url(['series','battle','team','player','obs'].includes(view)?'air':view,{stage:ev.target.value});else if(ev.target.type!=='search')filter(ev.target)};
root.onclick=async ev=>{const b=ev.target.closest('[data-action]');if(!b)return;const x=b.dataset.action;if(x==='reload')return location.reload();if(x==='fullscreen')return document.documentElement.requestFullscreen?.();if(x==='copy'){try{await navigator.clipboard.writeText(location.href);b.textContent='Скопировано'}catch{prompt('Ссылка на экран',location.href)}return}
 if(x.startsWith('account-')){await accountAction(x.slice(8),s.mode);render();return}if(!remote)provider.change(x)};
addEventListener('hashchange',route);
try{await provider.init();await route()}catch{provider.status='Сервис временно недоступен';render()}
