// The scoreboard uses only accepted matches. The stream below it expires independently.
export function battleCenter({s,series,q,view,e,num,teamName,players,avatar,url,roundName}){
 const now=Date.now();
 const feeds=new Map();
 for(const group of s.telemetry||[]){
  const members=(group.members||[]).filter(p=>Math.abs(now-Date.parse(p.updated))<10000).map(p=>({...p,trail:Array.isArray(p.trail)?p.trail:[]}));
  const old=feeds.get(group.team);
  if(members.length&&(!old||group.updated>old.updated))feeds.set(group.team,{...group,members});
 }
 const pairs=series.filter(m=>m.sides.every(x=>x.team)&&(!s.rules.qualification_slots||s.rules.promoted||m.round<=s.rules.qualification_rounds));
 const current=pairs.find(m=>m.id===q.get('id'))||pairs.find(m=>m.sides.some(x=>feeds.get(x.team)?.series===m.id))||pairs.find(m=>!m.winner)||pairs.at(-1);
 const overlay=view==='obs';
 const stream=current?.sides.map(x=>{
  const group=feeds.get(x.team);
  return group?.series===current.id&&!current.winner?group.members:[];
 })||[];
 const active=stream.flat().length;
 const mode={single:'1×1',duo:'2×2',trio:'3×3'}[s.mode];
 const events=[];
 const total=(members,key)=>members.reduce((n,p)=>n+(p[key]||0),0);
 const nick=p=>players.get(p.player)?.name||'Игрок';
 function line(p){
  const max=p.maximum||0;
  const known=p.hp>=0&&p.hp!=null;
  const hp=known?(p.hp===0?'Уничтожен':num(p.hp)+(max?' / '+num(max):'')+' HP'):'HP уточняется';
  const percent=known&&max?Math.min(100,p.hp*100/max):0;
  for(let i=1;i<p.trail.length;i++){
   const [t,d,k,h]=p.trail[i], prev=p.trail[i-1];
   const changes=[];
   if(d>prev[1])changes.push('+'+num(d-prev[1])+' урона');
   if(k>prev[2])changes.push('+'+(k-prev[2])+' фр.');
   if(h===0&&prev[3]>0)changes.push('Танк уничтожен');
   else if(h>=0&&prev[3]>h)changes.push('−'+num(prev[3]-h)+' HP');
   if(changes.length)events.push({t,name:nick(p),text:changes.join(' · ')});
  }
  return '<div class="bc-player">'+avatar(p.player)+'<div><b>'+e(nick(p))+'</b><small>'+e(p.tank||'Техника уточняется')+'</small></div><div class="bc-health">'+hp+'<i><em style="width:'+percent+'%"></em></i></div></div>';
 }
 function side(x,i,details){
  const members=stream[i], won=current.winner===x.team;
  const name='<b>'+e(teamName(x.team))+'</b>';
  const score='<strong>'+num(x.total)+'</strong>';
  const games='<small>'+x.games+' / '+current.limit+' боёв</small>';
  const progress='<div class="bc-meter"><i style="width:'+Math.min(100,x.games/current.limit*100)+'%"></i></div>';
  if(!details)return '<section class="bc-team bc-'+i+'">'+name+score+games+progress+'</section>';
  return '<section class="bc-detail bc-'+i+'"><div class="bc-title">'+name+'<span>'+(members.length?'В бою · '+members.length:won?'Победитель':current.winner?'Серия завершена':'Ждём сигнал')+'</span></div>'+
   (members.length?members.map(line).join('')+'<div class="bc-values">'+[['Урон','damage'],['Фраги','kills'],['Предв. очки','points']].map(([label,key])=>'<div><small>'+label+'</small><b>'+num(total(members,key))+'</b></div>').join('')+'</div>':
    '<p class="bc-muted">'+(current.winner?'Итог серии · '+num(x.total)+' очк.':'Свежих данных от игроков пока нет')+'</p>')+'</section>';
 }
 function graph(){
  const stamps=[...new Set(stream.flatMap(group=>group.flatMap(p=>p.trail.map(r=>r[0]))))].sort((a,b)=>a-b);
  if(stamps.length<2)return '<p class="bc-muted">График появится после изменения показателей.</p>';
  const lines=stream.map(group=>stamps.map(t=>group.reduce((sum,p)=>sum+((p.trail.filter(r=>r[0]<=t).at(-1)||[])[1]||0),0)));
  const peak=Math.max(1000,Math.ceil(Math.max(...lines.flat())/1000)*1000);
  const x=t=>Math.round((t-stamps[0])*600/(stamps.at(-1)-stamps[0]));
  const y=d=>154-Math.round(d*144/peak);
  const paths=lines.map((values,i)=>{
   if(!stream[i].length)return '';
   const path=values.map((v,j)=>j?'H'+x(stamps[j])+'V'+y(v):'M0 '+y(v)).join(' ');
   return '<g class="bc-'+i+'"><path d="'+path+' V154 H0 Z" fill="var(--team)" opacity=".09"/><path d="'+path+'" stroke="var(--team)" fill="none" stroke-width="3"/><circle cx="600" cy="'+y(values.at(-1))+'" r="5" fill="var(--team)"/></g>';
  }).join('');
  return '<div class="bc-plot"><small>'+num(peak)+'</small><svg viewBox="-5 0 615 160" preserveAspectRatio="none" role="img" aria-label="Суммарный урон передающих данные игроков"><path d="M0 10H600 M0 58H600 M0 106H600 M0 154H600" stroke="#ffffff20"/>'+paths+'</svg></div><div class="bc-axis"><small>'+clock(stamps[0])+'</small><small>'+clock(stamps.at(-1))+'</small></div>';
 }
 const clock=t=>new Date(t*1000).toLocaleTimeString('ru-RU');
 const status=!current?'Ожидаем посев':current.state==='technical'?'Техническая победа':current.winner?'Победа · '+e(teamName(current.winner)):current.state==='tie'?'Решение судьи':s.state==='paused'?'Пауза':s.state==='closed'?'Завершено':active?'В бою':'Между боями';
 const summary=current?'<div class="bc-summary"><div class="bc-kicker">'+e(roundName(current.round))+' · '+mode+' · '+current.round+'.'+current.index+'</div><div class="bc-duel">'+side(current.sides[0],0,false)+'<span>:</span>'+side(current.sides[1],1,false)+'</div><div class="bc-state">'+status+'</div></div>':'<div class="bc-summary">'+e(s.title)+' · '+status+'</div>';
 const detail=current?'<div class="bc-split">'+current.sides.map((x,i)=>side(x,i,true)).join('')+'</div>':'';
 const compact=q.get('layout')!=='full';
 const panel='<div class="bc-overlay">'+summary+(compact?'':detail)+'</div>';
 if(overlay)return panel;
 const target={...(q.get('id')&&current?{id:current.id}:{}),layout:compact?'score':'full',bg:'transparent'};
 const link=url('obs',target);
 const preview=view==='studio';
 const picker='<select aria-label="Выбор пары" data-filter="id"><option value="">Автовыбор пары</option>'+pairs.map(m=>'<option value="'+e(m.id)+'" '+(q.get('id')===m.id?'selected':'')+'>'+m.round+'.'+m.index+' · '+e(m.sides.map(x=>teamName(x.team)).join(' — '))+'</option>').join('')+'</select>';
 const toolbar='<div class="bc-tools">'+picker+'<a class="button" href="'+e(url(preview?'center':'studio',target))+'">'+(preview?'Центр боя':'Настроить OBS')+'</a></div>';
 if(preview)return '<div class="bc">'+toolbar+'<div class="bc-preview">'+panel+'</div><div class="bc-tools"><select data-filter="layout" aria-label="Вид табло"><option value="score">Только счёт</option><option value="full" '+(!compact?'selected':'')+'>Счёт и составы</option></select><a class="button" href="'+e(link)+'" target="_blank">Открыть табло ↗</a><button class="primary" data-action="obs-url" data-url="'+e(link)+'">Скопировать ссылку OBS</button></div><p>OBS → Источники → + → Браузер. Вставь ссылку и задай размер 960 × '+(compact?'280':'780')+' пикселей. Перетащи табло поверх игры.</p></div>';
 const log=events.sort((a,b)=>b.t-a.t).slice(0,6).map(row=>'<div class="bc-event"><time>'+clock(row.t)+'</time><b>'+e(row.name)+'</b><span>'+e(row.text)+'</span></div>').join('');
 return '<div class="bc">'+toolbar+summary+detail+(current?'<div class="bc-split"><section><h3>Урон в текущем бою</h3>'+graph()+'</section><section><h3>Ход боя</h3>'+(log||'<p class="bc-muted">Ждём события от игроков.</p>')+'</section></div><p class="bc-muted">Счёт серии учитывает завершённые бои. В трансляции видны игроки, включившие показ в Discord → Мой бой.</p>':'')+'</div>';
}
