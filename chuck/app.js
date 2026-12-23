import {battleCenter} from './center.js?v=1';
import {showCareer,stopCareer} from './career.js?v=1';
import { Provider,remote,cloud } from './provider.js?v=profiles1';
import { account,accountAction } from './account.js?v=0614';
import { config } from './config.js';
const $=s=>document.querySelector(s),root=$('#app');
const provider=new Provider(render);
let q,s,teams,players,gameList,series,view;
const menu={air:'Эфир',center:'Центр боя',bracket:'Сетка',ranking:'Таблица',battles:'Бои',archive:'Турниры',rules:'Регламент'};
const portalLink='<a href="/">← Выбор игр</a>';
const titles={...menu,studio:'Табло для OBS','archive-stage':'Итоги турнира',series:'Серия',team:'Состав',player:'Участник',battle:'Зачтённый бой',account:'Участие',obs:'Табло'};
const stageViews=new Set(['air','bracket','ranking','battles','rules']);
const detailViews=new Set(['series','battle','team','player']);
const states={technical:'Техническая победа · неявка',running:'Идёт серия',waiting:'Ожидаем победителя',done:'Завершена',tie:'Решение судьи',bye:'Свободный слот',closed:'Завершён',paused:'Пауза'};
const outcomes={win:'Победа',draw:'Ничья',loss:'Поражение'};
const modes={single:'1×1',duo:'2×2',trio:'3×3'};
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':Number(v).toLocaleString('ru-RU');
const time=v=>v?new Date(v).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'—';
const date=v=>v?new Date(v).toLocaleString('ru-RU',{timeZoneName:'short'}):'Без ограничения';
const fmt=id=>modes[id.split('.')[1]]||'';
function inArchive(){
 return view==='archive-stage'||(detailViews.has(view)&&(s?.state==='closed'||q?.get('archive')==='1'));
}
function url(v,fields={}){
 const inherited=detailViews.has(v)&&inArchive()?{archive:'1'}:{};
 const scoped=v==='archive'||v==='account'||v==='career'?{}:{stage:provider.id||'chuck.single.1'};
 return '#'+new URLSearchParams({...scoped,view:v,...inherited,...fields}).toString();
}
const a=(v,label,fields={},cls='')=>'<a class="'+cls+'" href="'+e(url(v,fields))+'">'+e(label)+'</a>';
const empty=msg=>'<p class="empty">'+e(msg)+'</p>';
const opt=(v,label,sel)=>'<option value="'+e(v)+'" '+(v===sel?'selected':'')+'>'+e(label)+'</option>';
const btn=(action,label,cls='')=>'<button class="'+cls+'" data-action="'+action+'">'+e(label)+'</button>';
const teamName=id=>teams.get(id)?.name||'Ожидается состав';
const tn=id=>id?a('team',teamName(id),{id}):'Ожидается состав';
function avatar(id,cls=''){
 const name=players.get(id)?.name||'Участник';
 const initials=name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toLocaleUpperCase('ru-RU');
 const src=provider.avatars?.has(id)?cloud+'/avatars/'+encodeURIComponent(id)+'?tournament='+encodeURIComponent(s.tournament):null;
 return '<span class="avatar '+cls+'" aria-hidden="true"><span>'+e(initials)+'</span>'+(src?'<img src="'+e(src)+'" alt="" width="64" height="64" loading="lazy" decoding="async">':'')+'</span>';
}
const pn=id=>'<a class="profile-link" href="'+e(url('player',{id}))+'">'+avatar(id)+'<span>'+e(players.get(id)?.name||'Участник')+'</span></a>';
const depth=()=>s.rules.qualification_rounds||0;
const selecting=()=>!!s.rules.qualification_slots&&!s.rules.promoted;
const placesFilled=()=>depth()?s.rounds[depth()-1].filter(m=>m.winner).length:0;
const showSelection=()=>selecting()||!!depth()&&q.get('phase')==='qualification';
function phaseTabs(section,qual){
 if(!depth()||selecting())return '';
 const tab=(v,label,active)=>a(inArchive()?'archive-stage':section,label,{phase:v,...(inArchive()?{section}:{})},active?'active':'');
 return '<nav class="archive-tabs">'+tab('qualification','Квалификация',qual)+tab('main','Основной турнир',!qual)+'</nav>';
}
const roundName=i=>i<=depth()?'Отбор · раунд '+i:['Финал','Полуфинал','Четвертьфинал','1/8 финала'][s.rounds.length-i]||'Раунд '+i;
const matchState=m=>m.winner?(states[m.state]||'Завершена'):provider.paused||s.state==='paused'?'Пауза':m.state==='running'&&s.ends&&Date.parse(s.ends)<Date.now()?'Дедлайн истёк':states[m.state]||m.state;
function badge(name,cl=''){return '<span class="tag '+cl+'">'+e(name)+'</span>'}
function crest(i){return '<span class="crest c'+i+'" aria-hidden="true"><i></i></span>'}
function directCup(){
 return !!s.rules.final_only||!!(s.rounds.length&&!s.battles.some(b=>!b.series));
}
function phaseName(){
 if(selecting())return !depth()?'Квалификация · регистрация':'Квалификация · прошли '+placesFilled()+' из '+s.rules.qualification_slots;
 if(s.rounds.length)return 'Основной турнир';
 if(s.rules.registration_only)return 'Регистрация';
 return directCup()?'Основной турнир · до посева':'Квалификация';
}
function faces(id){
 return (teams.get(id)?.players||[]).map(member=>avatar(member)).join('');
}
function mainTable(qual=selecting()){
 const matches=series.filter(m=>qual?m.round<=depth():m.round>depth());
 const results=matches.length>0;
 const entered=new Set(matches.flatMap(m=>m.sides.map(x=>x.team)).filter(Boolean));
 const ids=new Set(matches.map(m=>m.id));
 const rows=s.teams.filter(t=>!results||entered.has(t.id)).map(t=>{
  const bs=gameList.filter(b=>ids.has(b.series)&&b.team===t.id);
  const last=matches.filter(m=>m.sides.some(x=>x.team===t.id)).at(-1);
  const status=!last?'Заявка принята':last.winner===t.id&&qual&&last.round===depth()?'Прошли отбор':
    last.winner===t.id&&last===series.at(-1)?(last.state==='technical'?'Техническая победа':'Победитель'):
    last.winner===t.id?'Проход дальше':roundName(last.round)+(last.winner?' · выбыл':'');
  return {...t,points:bs.reduce((a,b)=>a+b.points,0),wins:bs.filter(b=>b.outcome==='win').length,count:bs.length,status,last};
 }).sort((a,b)=>(b.last?.round||0)-(a.last?.round||0)||b.points-a.points||a.name.localeCompare(b.name));
 return '<h2>'+(qual?'Квалификация':results?'Основной турнир':'Заявки')+' · '+rows.length+'</h2>'+
  '<p class="career-note">'+(qual?'Прошли отбор · '+placesFilled()+' из '+s.rules.qualification_slots+'. В каждой паре очки считаются заново.':results?'Очки суммированы по раундам. Победителя определяет сетка.':'Зачёт начнётся после открытия пары. До этого можно проверить состав.')+'</p>'+
  (rows.map(t=>'<div class="cup-side"><span class="mini-faces">'+faces(t.id)+'</span><div>'+tn(t.id)+'<small>'+e(t.status)+'</small></div>'+
   (results?'<span>'+t.count+' боёв · '+t.wins+' поб.</span><strong>'+num(t.points)+' очк.</strong>':'')+'</div>').join('')||empty('Ждём первую заявку.'));
}
function tables(archive=false){
 if(s.rules.qualification_slots)return phaseTabs('ranking',showSelection())+mainTable(showSelection());
 const hasBoth=s.rounds.length&&!directCup();
 if(!s.rounds.length&&!directCup())return ranking();
 if(!hasBoth)return mainTable();
 const qual=q.get('phase')==='qualification';
 const tab=(v,label,selected)=>a(archive?'archive-stage':'ranking',label,{phase:v,...(archive?{section:'ranking'}:{})},selected?'active':'');
 return '<nav class="archive-tabs">'+tab('main','Основной',!qual)+tab('qualification','Квалификация',qual)+'</nav>'+(qual?ranking():mainTable());
}
function board(m){
  if(!m){
   if(directCup())return '<article class="panel">'+mainTable()+'</article>';
   if(s.standings.length)return '<article class="panel"><h2>Квалификация</h2>'+ranking(false)+'</article>';
   return '<article class="panel match-empty"><h2>Матчи ещё не открыты</h2><p>Здесь появятся пары и счёт после открытия этапа организатором.</p>'+a('account','Как участвовать →',{format:s.mode},'button')+'</article>';
  }
  return '<article class="scoreboard '+(m.winner?'has-winner':'')+'"><header><span>'+e(roundName(m.round))+' <b> / </b> Серия '+m.index+'</span>'+badge(matchState(m),m.winner?'gold':'dark')+'</header><div class="duel">'+m.sides.map((x,i)=>'<div class="side side'+i+(m.winner&&x.team===m.winner?' winning-side':'')+'">'+(teams.get(x.team)?.players?.length?'<div class="face-stack">'+teams.get(x.team).players.map(p=>avatar(p,'on-score')).join('')+'</div>':crest(i))+'<h2>'+(x.bye?'Свободный слот':tn(x.team))+'</h2><strong class="score">'+num(x.total)+'</strong><span>очков</span><div class="ticks" aria-hidden="true">'+Array.from({length:Math.min(15,m.limit)},(_,j)=>'<i class="'+(j<x.games?'on':'')+'"></i>').join('')+'</div><small>'+x.games+'/'+m.limit+' боёв · '+x.wins+' поб.</small></div>').join('<span class="vs">VS</span>')+'</div><footer><span>'+(m.winner?'Победитель · '+tn(m.winner):'До '+m.limit+' боёв на сторону')+'</span>'+(view==='series'?'':a('series','Открыть серию ↗',{id:m.id}))+'</footer></article>'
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
 const grid=s.rounds.length>1?'<section class="panel"><div class="panel-title"><h2>Другие пары</h2>'+a('bracket','Вся сетка →')+'</div>'+bracket(true)+'</section>':'';
 const tele=m&&s.telemetry?.length?'<section class="panel"><h2>Боевые данные</h2>'+m.sides.filter(x=>x.team).map(x=>telemetry(x.team)).join('')+'</section>':'';
 const notice=selecting()&&depth()&&placesFilled()===s.rules.qualification_slots?'<p class="career-note">Отбор завершён · прошли '+placesFilled()+' · ждём открытия основной сетки</p>':'';
 return notice+'<div class="broadcast"><div class="stack">'+board(m)+(obs?'':sim()+grid)+'</div><aside class="stack">'+recent+(obs?'':tele)+'</aside></div>'+(obs&&s.rounds.length>1?bracket(true):'')
}
function matchCard(m){return '<a class="match" href="'+e(url('series',{id:m.id}))+'"><small>'+e(matchState(m))+'</small>'+m.sides.map(t=>'<span class="'+(t.team&&t.team===m.winner?'winner':'')+'"><b>'+e(t.bye?'Свободный слот':teamName(t.team))+'</b><em>'+t.games+'/'+m.limit+'</em><strong>'+num(t.total)+'</strong></span>').join('')+'</a>'}
function bracketPortrait(side){
 const members=teams.get(side.team)?.players||[];
 return members.length?'<span class="bracket-avatar">'+members.map(id=>avatar(id)).join('')+'</span>':'<span class="bracket-placeholder" aria-hidden="true">·</span>';
}

function bracketNode(match,level,index){
 const label='Пара '+match.round+'.'+match.index;
 const contents=match.sides.map(side=>{
  const winner=side.team&&side.team===match.winner;
  const name=side.bye?'Свободный слот':teamName(side.team);
  return '<span class="bracket-side '+(winner?'bracket-winner':'')+'">'+bracketPortrait(side)+
   '<span class="bracket-side-label"><b title="'+e(name)+'">'+e(name)+'</b><small>'+side.games+'/'+match.limit+' боёв'+(winner?' · Победитель':'')+'</small></span>'+
   '<strong>'+num(side.total)+'</strong></span>';
 }).join('');
 const slot=(2**level)*index+1;
 return '<a class="match bracket-node '+(match.winner?'round-winner':'')+'" style="--slot:'+slot+';--span:'+(2**level)+'" href="'+e(url('series',{id:match.id}))+'">'+
  '<span class="bracket-match-head"><span>'+label+'</span><span>'+e(matchState(match))+'</span></span>'+contents+'</a>';
}

function roundConnections(level,rounds){
 const links=rounds[level].map((match,index)=>{
  const next=rounds[level+1][Math.floor(index/2)];
  const span=2**level;
  const y=span*(index+.5);
  const target=2*span*(Math.floor(index/2)+.5);
  const active=!!match.winner&&next?.sides.some(side=>side.team===match.winner);
  return '<span class="bracket-connector '+(active?'advanced':'')+'" style="--from:'+y+';--to:'+target+';--top:'+Math.min(y,target)+';--height:'+Math.abs(y-target)+'"><i></i><i></i><i></i></span>';
 }).join('');
 return '<div class="bracket-connectors" aria-hidden="true">'+links+'</div>';
}

function bracket(compact=false){
 if(!s.rounds.length)return empty(selecting()?'После жеребьёвки здесь появятся пары отбора. Мест в основной сетке · '+s.rules.qualification_slots:'Сетка появится после посева.');
 const qual=compact?selecting():showSelection();
 const rounds=qual?s.rounds.slice(0,depth()):s.rounds.slice(depth());
 const final=rounds.at(-1)[0];
 const nav=compact?'':phaseTabs('bracket',qual);
 const progress=qual?'<p class="career-note">Прошли отбор · '+placesFilled()+' из '+s.rules.qualification_slots+
   (selecting()&&placesFilled()===s.rules.qualification_slots?' · Ждём открытия основной сетки':'')+'</p>':'';
 if(!qual&&rounds.length===1)return nav+'<div class="bracket-final" aria-label="Графическая сетка финала">'+board(final)+'</div>';
 const current=rounds.findIndex(row=>row.some(m=>['running','tie','paused'].includes(m.state)))+1;
 const chosen=Math.min(rounds.length,Math.max(1,Number(q.get('round'))||current||rounds.length));
 const tabs=compact?'':'<label class="mobile-round">Раунд <select data-filter="round">'+rounds.map((row,i)=>opt(String(i+1),roundName(row[0].round),String(chosen))).join('')+'</select></label>';
 const graph=rounds.map((round,i)=>{
  const title=e(roundName(round[0].round));
  const column='<section class="bracket-column '+(chosen===i+1?'chosen':'')+'" aria-label="'+title+'">'+
   '<h3>'+title+'</h3><div class="bracket-slots">'+round.map((match,index)=>bracketNode(match,i,index)).join('')+'</div></section>';
  return column+(i<rounds.length-1?roundConnections(i,rounds):'');
 }).join('');
 return nav+progress+'<div class="bracket-board">'+tabs+'<div class="bracket-scroll '+(compact?'is-compact':'')+'" role="region" aria-label="Графическая турнирная сетка" tabindex="0">'+
  '<div class="bracket-diagram" style="--slots:'+rounds[0].length+'">'+graph+'</div></div>'+
  (!qual&&final.winner?'<p class="bracket-champion">Победитель · '+tn(final.winner)+'</p>':'')+'</div>';
}

function search(){return '<input type="search" data-filter="search" value="'+e(q.get('search')||'')+'" placeholder="Поиск" aria-label="Поиск">'}
function ranking(filters=true){
 const rows=s.standings.filter(r=>!filters||r.name.toLowerCase().includes((q.get('search')||'').toLowerCase()));
 const sort=q.get('sort')||'rank';if(filters&&['total','damage','wins','games'].includes(sort))rows.sort((a,b)=>b[sort]-a[sort]);
 return (filters?'<div class="filters">'+search()+'<select aria-label="Сортировка" data-filter="sort">'+Object.entries({rank:'По месту',total:'По очкам',damage:'По урону',wins:'По победам',games:'По боям'}).map(([v,n])=>opt(v,n,sort)).join('')+'</select></div>':'')+'<div class="scroll"><table><thead><tr><th>Место</th><th>Состав</th><th>Очки</th><th>Бои</th><th>Победы</th><th>Урон</th><th>Ср. урон</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.rank+(s.standings.filter(other=>other.rank===r.rank).length>1?' =':'')+'</td><td>'+tn(r.team)+'</td><td>'+num(r.total)+'</td><td>'+r.games+'/'+s.rules.limit+'</td><td>'+r.wins+'</td><td>'+num(r.damage)+'</td><td>'+num(r.games?Math.round(r.damage/r.games):null)+'</td></tr>').join('')+'</tbody></table></div>'
}
function battles(archive=false){const team=q.get('team')||'',outcome=q.get('outcome')||'',term=(q.get('search')||'').toLowerCase(),rows=gameList.filter(b=>(!team||b.team===team)&&(!outcome||b.outcome===outcome)&&[b.map,teamName(b.team),...b.members.map(m=>players.get(m.player)?.name)].join(' ').toLowerCase().includes(term)),n=Math.max(1,Math.min(Math.ceil(rows.length/10),Number(q.get('page'))||1));
 const link=p=>a(archive?'archive-stage':'battles',String(p),{...(archive?{section:'battles'}:{}),team,outcome,search:term,page:p},p===n?'current':'');
 return '<div class="filters">'+search()+'<select aria-label="Состав" data-filter="team">'+opt('','Все составы',team)+s.teams.map(t=>opt(t.id,t.name,team)).join('')+'</select><select aria-label="Исход" data-filter="outcome">'+opt('','Все исходы',outcome)+Object.entries(outcomes).map(([v,n])=>opt(v,n,outcome)).join('')+'</select></div>'+battleRows(rows.slice((n-1)*10,n*10))+'<nav class="pages">'+Array.from({length:Math.ceil(rows.length/10)},(_,i)=>link(i+1)).join(' ')+'</nav>'
}
function stats(items){return '<dl class="stats">'+items.map(([k,v])=>'<div><dt>'+e(k)+'</dt><dd>'+e(v)+'</dd></div>').join('')+'</dl>'}
function detail(){
 const id=q.get('id');if(view==='battle'){const b=s.battles.find(x=>x.id===id);if(!b)return empty('Бой не найден на этом этапе.');
 return '<h2>'+e(b.map||'Карта неизвестна')+'</h2>'+badge(outcomes[b.outcome]||'Принят')+' · '+tn(b.team)+stats([['Очки',num(b.points)],['Урон',num(b.damage)],['Фраги',num(b.kills)]])+'<p>Начало боя · '+date(b.started)+'</p><p>Принят в зачёт · '+(b.accepted?date(b.accepted):'время неизвестно')+'</p><h3>Вклад участников</h3>'+b.members.map(m=>'<p>'+(m.player?pn(m.player):'Участник взвода')+' · '+e(m.tank||'Техника неизвестна')+' · '+num(m.damage)+' урона · '+num(m.kills)+' фр.</p>').join('')+(b.series?a('series','Перейти к серии →',{id:b.series}):'Квалификация')}
 if(view==='series'){const m=series.find(x=>x.id===id);return m?board(m)+m.sides.filter(x=>x.team).map(x=>'<h3>'+tn(x.team)+'</h3>'+battleRows(gameList.filter(b=>b.series===id&&b.team===x.team))).join(''):empty('Пара не найдена на этом этапе.')}
 const t=teams.get(id),p=players.get(id);
 if(view==='team'&&t){const bs=s.battles.filter(b=>b.team===id);let total=0;const points=[0,...bs.map(b=>total+=b.points)];return '<h2>'+e(t.name)+'</h2><p>'+t.players.map(pn).join(' · ')+'</p><h3>Накопленные очки этапа</h3><div class="graph" role="img" aria-label="'+e(points.join(' → '))+'">'+points.map(x=>'<div title="'+num(x)+'" style="height:'+Math.max(2,100*x/Math.max(1,...points))+'%"></div>').join('')+'</div><p>'+num(total)+' очков · '+bs.length+' боёв</p>'+s.standings.filter(r=>r.team===id&&!directCup()).map(r=>'<p>Квалификация · место '+r.rank+' · '+num(r.total)+' очков</p>').join('')+series.filter(m=>m.sides.some(x=>x.team===id)).map(matchCard).join('')+'<h3>Бои состава</h3>'+battleRows([...bs].reverse())}
 if(view==='player'&&p){const bs=gameList.filter(b=>b.members.some(m=>m.player===id));const ms=bs.flatMap(b=>b.members.filter(m=>m.player===id));return '<h2 class="profile-title">'+avatar(id,'large')+e(p.name)+'</h2>'+a('career','Все турниры и рекорды →',{id},'button')+'<p>'+s.teams.filter(t=>t.players.includes(id)).map(t=>tn(t.id)).join(' · ')+'</p>'+stats([['Зачтённые бои',bs.length],['Урон',num(ms.reduce((a,m)=>a+m.damage,0))],['Фраги',num(ms.reduce((a,m)=>a+m.kills,0))]])+battleRows(bs)}
 return empty('Запись на этом этапе не найдена.')
}
function rules(){const r=s.rules;return (r.qualification_slots?'<p>Отбор на выбывание · '+r.qualification_slots+' мест в основной сетке · '+(r.qualification_limit||r.limit)+' боёв на сторону за раунд. Проход определяется в каждой паре. Очки между сериями не переносятся.</p>':'')+'<h2>'+e(s.title)+'</h2><p class="formula">⌊урон × '+r.damage_percent+'%⌋ + фраги × '+num(r.frag)+' + бонус за исход</p>'+stats([['Победа',num(r.win)],['Ничья',num(r.draw)],['Поражение',num(r.loss)]])+'<p>Бонус за исход начисляется составу один раз. В зачёт идут случайные бои зарегистрированного состава.</p><p>'+(!directCup()?'Квалификация · '+r.limit+' боёв. ':s.rounds.length?'Основной турнир. ':'После посева · '+r.limit+' боёв за раунд. ' )+' Уровни '+r.min_tier+'–'+r.max_tier+'. Минимальный урон · '+r.min_damage+'. Допустимые режимы · '+e(r.gameplay.join(', '))+' (0 — стандартный).</p><p>При равенстве · '+e(({wins_damage:'победы, затем урон',damage:'урон',shared:'общее место'})[r.tie]||r.tie)+'. При полном равенстве в серии решение принимает организатор.</p>'+s.rounds.map((rnd,i)=>'<p>'+roundName(i+1)+' · по '+rnd[0].limit+' боёв</p>').join('')+'<p>Старт · '+(s.starts?date(s.starts):'открыт организатором')+'<br>Дедлайн · '+date(s.ends)+'</p><h3>Участие в турнире</h3>'+a('account','Регистрация и установка личного мода · '+modes[s.mode]+' →',{format:s.mode})+'<h3>Команды в Discord</h3>'+['/help_tournament','/bracket','/team_results'].map(x=>'<code>'+x+'</code>').join(' ')}
function currentStage(mode,tournament){
 return provider.stages.filter(row=>(!tournament||row.id.startsWith(tournament+'.'))&&row.id.split('.')[1]===mode)
  .sort((a,b)=>Number(a.state==='closed')-Number(b.state==='closed')||Number(b.id.split('.')[2])-Number(a.id.split('.')[2]))[0];
}
function defaultStage(){
 const live=currentStage(config.preferredMode||'single',config.tournament);
 if(config.tournament)return live?.id||provider.stages[0]?.id;
 return provider.stages.find(t=>t.id==='chuck.single.1')?.id||provider.stages[0]?.id;
}
function stageControls(){
 const formats=Object.entries(modes).map(([v,n])=>{
  const target=currentStage(v,s.tournament)||(!config.tournament&&currentStage(v));
  return target&&target.state!=='closed'?a(view,n,{stage:target.id},v===s.mode?'selected':''):'';
 }).join('');
 const options=provider.stages.filter(t=>t.id.startsWith(s.tournament+'.'+s.mode+'.')&&t.state!=='closed');
 const context=options.length>1
  ?'<label class="stage-select">Этап <select id="stage">'+options.map(t=>opt(t.id,t.title+' · '+t.id.split('.')[2],s.id)).join('')+'</select></label>'
  :'<span class="stage-context">'+e(phaseName())+' · '+e(s.title)+'</span>';
 return '<div class="switches"><div class="modes" aria-label="Формат">'+formats+'</div>'+context+'</div>';
}
const archiveSections={summary:'Итоги',bracket:'Сетка',battles:'Бои',ranking:'Таблица',rules:'Регламент'};
function archiveList(){
 const filt=q.get('format')||'',term=(q.get('search')||'').trim().toLowerCase();
 const cards=provider.stages.filter(t=>(t.completed||t.state==='closed')&&(!filt||t.id.split('.')[1]===filt)&&t.title.toLowerCase().includes(term))
  .sort((a,b)=>(Date.parse(b.updated)||0)-(Date.parse(a.updated)||0)||Number(b.id.split('.')[2])-Number(a.id.split('.')[2]));
 return '<div class="filters">'+search()+'<select data-filter="format" aria-label="Формат">'+opt('','Все форматы',filt)+Object.entries(modes).map(([k,v])=>opt(k,v,filt)).join('')+'</select></div>'+
  (cards.length?'<div class="archive-list">'+cards.map(t=>'<article class="archive"><div>'+badge(fmt(t.id),'gold')+'<p>'+e(t.updated?date(t.updated):'Завершён')+'</p><h2>'+e(t.title)+'</h2>'+a('archive-stage','Смотреть итоги →',{stage:t.id},'button')+'</div></article>').join('')+'</div>':empty('В архиве пока нет турниров по этим условиям.'));
}
function archiveStage(m){
 if(s.state!=='closed'&&!m?.winner)return empty('Турнир ещё идёт.')+a('air','Открыть эфир →',{stage:s.id},'button');
 const section=Object.hasOwn(archiveSections,q.get('section'))?q.get('section'):'summary';
 const tabs='<nav class="archive-tabs" aria-label="Разделы турнира">'+Object.entries(archiveSections).map(([k,v])=>a('archive-stage',v,{section:k},section===k?'active':'')).join('')+'</nav>';
 const summary=m?board(m)+stats([['Формат',modes[s.mode]],['Зачтено боёв',s.battles.length],['Составов',s.teams.length]]):directCup()?mainTable():ranking(false);
 const sections={summary:()=>summary,bracket:()=>bracket(),battles:()=>battles(true),ranking:()=>tables(true),rules:()=>rules()};
 return tabs+sections[section]();
}
function navHref(key){
 if(key==='archive'||key==='account')return url(key);
 if(!s)return '#view='+key;
 const stage=s.state==='closed'?defaultStage():s.id;
 return url(key,{stage});
}
function mainNav(){
 const active=inArchive()?'archive':view;
 const career=a('career','Мой профиль',{},view==='career'?'active':'');
 return career+Object.entries(menu).map(([k,n])=>'<a '+(active===k?'class="active" aria-current="page"':'')+' href="'+e(navHref(k))+'">'+n+'</a>').join('');
}
function siteHeader(format){
 return '<header class="site-header"><div class="site-inner"><a class="brand" href="'+e(defaultStage()?url('air',{stage:defaultStage()}):'#view=air')+'"><img src="./mark.svg" alt="" width="40" height="40"><span>ТУРНИР <b>ЧАКА</b></span></a><nav class="main-nav" aria-label="Разделы турнира">'+mainNav()+'</nav>'+a('account','Участвовать',{format},'join-link')+'</div></header>';
}
function guideLink(){return config.accounts===false?a('account','Как участвовать →',{},'button')+' ':''}
function publicGuide(){
 return config.accounts===false&&new URLSearchParams(location.hash.slice(1)).get('view')==='account';
}
function backNav(){
 const parent=history.state?.cupPrevious;
 const fallback=inArchive()&&view!=='archive-stage'?url('archive-stage',{stage:s.id}):
   view==='archive-stage'?'#view=archive':view==='series'?url('bracket'):view==='battle'?url('battles'):
   view==='air'||view==='account'||view==='career'||view==='archive'?'#view=air':url('air');
 return '<div class="return-row">'+(parent?btn('back','← Назад'):view==='air'?'':('<a href="'+e(fallback)+'">← Назад</a>'))+
   (view!=='air'?'<a href="#view=air">Эфир</a>':'')+portalLink+'</div>';
}
const careerView=()=>new URLSearchParams(location.hash.slice(1)).get('view')==='career';
function renderCareer(){
 view='career';document.body.classList.remove('transparent');
 document.title='Профиль · Турнир Чака';
 root.innerHTML=siteHeader(s?.mode||'duo')+'<main class="site-content" id="content">'+backNav()+
   '<section id="career" class="panel page"></section></main>';
 showCareer($('#career'));
}
function renderGuide(){
 view='account';
 document.body.classList.remove('transparent');
 document.title='Участие · Турнир Чака';
 const format=new URLSearchParams(location.hash.slice(1)).get('format');
 root.innerHTML=siteHeader(Object.hasOwn(modes,format)?format:'duo')+
  '<main class="site-content" id="content">'+backNav()+'<div class="heading guide-heading"><h1>Участие</h1>'+btn('copy','Копировать ссылку')+'</div><section class="panel page">'+account()+'</section></main>';
}
function render(){
 if(careerView())return;
 // Standings and avatar updates must not close an open help section.
 if(publicGuide()){if(!root.querySelector('.join-guide'))renderGuide();return}
 if(!provider.current&&location.hash.includes('view=obs')){
  root.innerHTML='<main class="bc-source"></main>';return;
 }
 if(!provider.current){root.innerHTML=siteHeader('duo')+'<main>'+portalLink+'<h1>Турнир Чака</h1><p>'+e(provider.status)+'</p>'+guideLink()+btn('reload','Повторить подключение')+'</main>';return}
 const focus=document.activeElement?.dataset?.filter,caret=focus==='search'?document.activeElement.selectionStart:null;
 s=provider.current;q=new URLSearchParams(location.hash.slice(1));view=q.get('view')||'air';if(s.state==='closed'&&stageViews.has(view)){q.set('section',view==='air'?'summary':view);view='archive-stage'}teams=new Map(s.teams.map(t=>[t.id,t]));players=new Map(s.players.map(p=>[p.id,p]));series=s.rounds.flat();gameList=[...s.battles].reverse();const m=series.find(m=>m.id===q.get('id'))||series.find(m=>['running','tie','paused'].includes(m.state))||(selecting()?series.filter(m=>m.round<=depth()&&m.winner&&m.state!=='bye').at(-1):series.at(-1));
 const demo=s.demo?badge('ДЕМО','demo'):'';
 document.body.classList.toggle('transparent',view==='obs');
 document.body.style.setProperty('--obs-scale',String(Math.max(.5,Math.min(1.5,Number(q.get('scale'))||1))));
 const title=view==='air'?'Турнирный эфир':view==='archive-stage'?s.title:titles[view]||'Турнир';
 const archiveCrumb=inArchive()?'<nav class="crumb" aria-label="Путь">'+a('archive','Архив')+(view==='archive-stage'?'<span> / '+e(modes[s.mode])+' · '+e(s.title)+'</span>':'<span> / </span>'+a('archive-stage',s.title))+'</nav>':'';
 const header=siteHeader(s.mode);
 const tools='<div class="tools">'+((view==='air'||view==='series')?a('studio','Табло OBS',view==='series'&&m?{id:m.id}:{},'button'):'')+btn('copy','Копировать ссылку')+'</div>';
 const heading='<div class="heading '+(view==='air'?'hero':view==='archive'?'archive-hero':'')+'"><div>'+archiveCrumb+
   (view==='air'?'<p class="eyebrow">WORLD OF TANKS EU</p>':'')+'<h1>'+e(title)+'</h1>'+
   (view==='air'?'<p class="hero-meta">'+(s.demo?demo:'<span class="status-dot" aria-hidden="true"></span>')+'<span>'+e(provider.status)+'</span><span>Обновлено '+time(s.updated)+'</span></p>':'')+'</div>'+tools+'</div>';
 const controls=(stageViews.has(view)||['center','studio'].includes(view))?stageControls():'';
 const centerView=['center','obs','studio'].includes(view);
 const body=centerView?battleCenter({s,series,q,view,e,num,teamName,players,avatar,url,roundName}):view==='air'?air(m):view==='bracket'?bracket():view==='ranking'?tables():view==='battles'?battles():view==='rules'?rules():view==='account'?account(s.mode):view==='archive'?archiveList():view==='archive-stage'?archiveStage(series.at(-1)):detail();
 const footer='<footer class="status"><span>● '+e(provider.status)+'</span><span>Обновлено '+time(s.updated)+' · '+e(Intl.DateTimeFormat().resolvedOptions().timeZone)+'</span><a href="./ASSETS.txt" target="_blank" rel="noopener">Иллюстрации</a></footer>';
 root.innerHTML=view==='obs'?'<main class="bc-source">'+body+'</main>':header+'<main class="site-content" id="content">'+backNav()+heading+controls+(view==='air'?body:'<section class="panel page">'+body+'</section>')+footer+'</main>';
 document.title=title+' · Турнир Чака';if(focus){const f=document.querySelector('[data-filter="'+CSS.escape(focus)+'"]');f?.focus();if(caret!=null&&f?.type==='search')f.setSelectionRange(caret,caret)}
}
async function route(){
 if(careerView())return renderCareer();
 stopCareer();
 if(publicGuide())return renderGuide();
 const params=new URLSearchParams(location.hash.slice(1)),id=params.get('stage')||defaultStage();
 if(!id){root.innerHTML=siteHeader('duo')+'<main>'+portalLink+'<h1>Турнир Чака</h1><p>Ожидаем публикацию этапа организатором.</p>'+guideLink()+btn('reload','Проверить снова')+'</main>';return}
 if(!provider.stages.some(t=>t.id===id)){root.innerHTML='<main>'+portalLink+'<h1>Турнир не найден</h1><a href="#">К турниру</a></main>';return}await provider.select(id);render()}
function filter(el){if(!el.dataset.filter)return;const p=new URLSearchParams(location.hash.slice(1));p.set('view',view);if(view==='archive')p.delete('stage');else p.set('stage',s.id);if(view==='archive-stage')p.set('section',q.get('section')||'summary');p.delete('page');if(el.value)p.set(el.dataset.filter,el.value);else p.delete(el.dataset.filter);history.replaceState(history.state,'','#'+p);render()}
root.oninput=ev=>{if(ev.target.type==='search')filter(ev.target)};
root.onchange=ev=>{if(ev.target.id==='stage')location.hash=url(['series','battle','team','player','obs'].includes(view)?'air':view,{stage:ev.target.value});else if(ev.target.type!=='search')filter(ev.target)};
root.addEventListener('error',ev=>{if(ev.target.matches?.('.avatar img'))ev.target.remove()},true);
root.onclick=async ev=>{
 const anchor=ev.target.closest('a[href^="#"]');
 if(anchor&&ev.button===0&&!ev.defaultPrevented&&!ev.ctrlKey&&!ev.metaKey&&!ev.shiftKey&&!ev.altKey&&anchor.hash){
   ev.preventDefault();
   if(anchor.hash!==location.hash){
     history.replaceState({...history.state,cupScroll:scrollY},'',location.href);
     history.pushState({cupPrevious:location.hash||'#view=air'},'',anchor.hash);
     scrollTo(0,0);await route();
   }
   return;
 }
 const b=ev.target.closest('[data-action]');if(!b)return;const x=b.dataset.action;
 if(x==='obs-url'){
  const href=new URL(b.dataset.url,location.href).href;
  try{await navigator.clipboard.writeText(href);b.textContent='Ссылка скопирована'}catch{prompt('Ссылка OBS',href)}
  return;
 }
 if(x==='back')return history.back();if(x==='reload')return location.reload();if(x==='fullscreen')return document.documentElement.requestFullscreen?.();if(x==='copy'){try{await navigator.clipboard.writeText(location.href);b.textContent='Скопировано'}catch{prompt('Ссылка на экран',location.href)}return}
 if(x==='copy-command'){const command=b.previousElementSibling.textContent;try{await navigator.clipboard.writeText(command);b.textContent='Скопировано'}catch{prompt('Команда Discord',command)}return}
 if(x.startsWith('account-')){await accountAction(x.slice(8),s.mode);render();return}if(['play','next','reset','pause'].includes(x)&&!remote)provider.change(x)};
addEventListener('hashchange',route);
setInterval(()=>{
 if(!s?.telemetry?.length||document.hidden||!['center','studio','obs','air'].includes(view))return;
 const fresh=s.telemetry.map(group=>({...group,members:group.members.filter(p=>Date.now()-Date.parse(p.updated)<10000)})).filter(group=>group.members.length);
 if(fresh.reduce((n,g)=>n+g.members.length,0)!==s.telemetry.reduce((n,g)=>n+g.members.length,0)){
  s.telemetry=fresh;
  render();
 }
},1500);
if(careerView())renderCareer();else if(publicGuide())renderGuide();
try{await provider.init(async()=>{if(!publicGuide()&&!careerView())await route()})}catch{provider.status='Сервис временно недоступен';render()}
