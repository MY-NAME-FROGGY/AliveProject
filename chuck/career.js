import {config} from './config.js';

const key='chuck-cup:public-player:v1';
const valid=id=>/^p-[a-f0-9]{20}$/.test(id||'');
export function remember(id){
  // A spectator bookmark, never a credential or a WoT/Discord ID.
  try { if(valid(id))localStorage.setItem(key,id);else localStorage.removeItem(key); }catch{}
}
function remembered(){try{return localStorage.getItem(key)}catch{return null}}
const esc=x=>String(x??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=x=>Number.isFinite(x)?x.toLocaleString('ru-RU'):'—';
const formats={single:'1×1',duo:'2×2',trio:'3×3'};
const stat=(name,value)=>'<div><small>'+name+'</small><strong>'+value+'</strong></div>';
const link=(v,stage,id)=>'#'+new URLSearchParams({view:v,stage,...(id?{id}:{})});
const action=(op,title)=>'<button data-career="'+op+'">'+title+'</button>';
const login='<a class="button" href="./link.html">Моя привязка</a>';
const isMine=()=>!new URLSearchParams(location.hash.slice(1)).get('id');
let generation=0,controller, timer;
export function stopCareer(){generation++;controller?.abort();clearTimeout(timer)}
function render(player,rows,mine,verified,nickname){
  const q=new URLSearchParams(location.hash.slice(1)),mode=q.get('format')||'';
  const cups=rows.filter(c=>!mode||mode===c.mode);
  const title=nickname||rows[0]?.name||'Игрок';
  const games=cups.flatMap(c=>c.games.map(g=>{
    const member=g.members?.find(m=>m.player===player);
    return {...g,c,personal:member||(c.mode==='single'?g:null)};
  })).sort((a,b)=>Date.parse(b.started)-Date.parse(a.started));
  const takeBest=(select)=>games.filter(g=>Number.isFinite(select(g))).sort((a,b)=>select(b)-select(a))[0];
  const high=takeBest(g=>g.points),dmg=takeBest(g=>g.personal?.damage),kills=takeBest(g=>g.personal?.kills);
  const pts=games.reduce((a,g)=>a+g.points,0),wins=games.filter(g=>g.outcome==='win').length;
  const src=config.supabase+'/functions/v1/cup/v1/avatars/'+encodeURIComponent(player)+'?tournament='+encodeURIComponent(config.tournament);
  const face='<span class="avatar large"><span>'+esc(Array.from(title)[0])+'</span><img alt="" src="'+esc(src)+'"></span>';
  const top='<div class="career-head">'+face+'<div><small>'+(mine?(verified?'Мой профиль · WoT EU':'Сохранённый профиль · просмотр'):'Профиль игрока')+'</small><h2>'+esc(title)+'</h2></div>'+
    (mine?'<div class="career-actions">'+login+action('forget','Убрать с устройства')+'</div>':'')+'</div>';
  const formatsBar='<nav class="archive-tabs">'+Object.entries({'':'Все форматы',...formats}).map(([f,label])=>{
    const params=new URLSearchParams(q);params.delete('page');if(f)params.set('format',f);else params.delete('format');
    return '<a class="'+(mode===f?'active':'')+'" href="#'+params+'">'+label+'</a>';
  }).join('')+'</nav>';
  if(!games.length)return top+formatsBar+'<p class="empty">Пока нет опубликованных боёв в этом формате.</p>';
  const details=g=>esc(g.map||'Карта неизвестна')+' · '+esc(g.personal?.tank||g.c.team)+' · '+formats[g.c.mode];
  const record=(label,g,val)=>g?'<a class="career-record" href="'+link('battle',g.c.id,g.id)+'"><small>'+label+' ↗</small><strong>'+n(val)+'</strong><span>'+details(g)+'</span></a>':'';
  const hot=[...games].sort((a,b)=>b.points-a.points||b.damage-a.damage).slice(0,3);
  const gameRow=g=>'<a class="career-row" href="'+link('battle',g.c.id,g.id)+'"><div><b>'+details(g)+'</b><small>'+esc(g.c.title)+' · '+new Date(g.started).toLocaleDateString('ru-RU')+' · '+(g.series?'Основной':'Квалификация')+'</small></div><span class="out-'+esc(g.outcome)+'">'+({win:'Победа',draw:'Ничья',loss:'Поражение'}[g.outcome]||'Зачтён')+'</span><strong>'+n(g.points)+' очк.</strong></a>';
  const page=Math.min(Math.ceil(games.length/10),Math.max(1,parseInt(q.get('page'),10)||1));
  const turn=(offset,label)=>{const a=new URLSearchParams(q);a.set('page',page+offset);return '<a class="button" href="#'+a+'">'+label+'</a>'};
  return top+formatsBar+'<div class="career-metrics">'+stat('Турниры',cups.length)+stat('Титулы',cups.filter(c=>c.champion).length)+stat('Бои',games.length)+stat('Победы',wins)+stat('Очки составов',n(pts))+'</div>'+
    '<h3>Рекорды</h3><div class="career-cards">'+record('Очки состава за бой',high,high.points)+record('Личный урон',dmg,dmg?.personal?.damage)+record('Личные фраги',kills,kills?.personal?.kills)+'</div>'+
    '<p class="career-note">Бонус за исход входит в очки состава один раз. Личные рекорды учитывают бои с известным вкладом игрока.</p>'+
    '<h3>Самые жаркие бои</h3><small>Три лучших по очкам состава. При равенстве выше бой с большим уроном.</small>'+hot.map(gameRow).join('')+
    '<h3>Сыгранные турниры</h3>'+cups.map(c=>'<a class="career-row" href="'+link(c.complete?'archive-stage':'air',c.id)+'"><div><b>'+esc(c.title)+'</b><small>'+formats[c.mode]+' · '+esc(c.team)+' · боёв '+c.games.length+'</small></div><span>'+(c.champion?'🏆 Победа':c.complete?'Завершён':'В игре')+'</span><strong>'+n(c.games.reduce((a,g)=>a+g.points,0))+' очк.</strong></a>').join('')+
    '<h3>История боёв</h3>'+games.slice((page-1)*10,page*10).map(gameRow).join('')+
    '<nav class="career-actions">'+(page>1?turn(-1,'← Новее'):'')+'<small>'+page+' / '+Math.ceil(games.length/10)+'</small>'+(games.length>page*10?turn(1,'Старше →'):'')+'</nav>';
}
export async function showCareer(el,quiet=false){
  stopCareer();
  const ticket=generation;
  controller=new AbortController();
  const signal=controller.signal;
  const deadline=setTimeout(()=>controller?.signal===signal&&controller.abort(),12000);
  const header={'content-type':'application/json'};
  let mine=isMine(),player=mine?remembered():new URLSearchParams(location.hash.slice(1)).get('id'),verified=false,nickname='';
  el.onclick=ev=>{
    const op=ev.target.closest('[data-career]')?.dataset.career;
    if(op==='forget'){remember(null);sessionStorage.removeItem('chuck-link:session');location.hash='view=career';}
    if(op)showCareer(el);
  };
  if(!quiet)el.innerHTML='<p class="empty">Загружаем результаты…</p>';
  try{
    const session=sessionStorage.getItem('chuck-link:session');
    if(mine&&session){
      const resp=await fetch(config.supabase+'/functions/v1/cup-link/me',{method:'POST',headers:{...header,authorization:'Bearer '+session},body:'{}',signal,redirect:'error'});
      if(ticket!==generation)return;
      if(resp.status===401)sessionStorage.removeItem('chuck-link:session');
      else if(resp.ok){
        const {profile}=await resp.json();if(ticket!==generation)return;
        player=profile?.player;nickname=profile?.nickname;verified=!!profile;remember(player);
      }else throw Error();
    }
    if(!valid(player)){
      el.innerHTML=verified?'<h2>'+esc(nickname)+'</h2><p>Профиль подтверждён. Статистика появится после регистрации и синхронизации состава.</p>'+login+action('refresh','Обновить'):
        '<h2>Мои турниры и рекорды</h2><p>Войди через Discord. Если аккаунт WoT уже привязан, повторный вход в Wargaming не нужен.</p>'+login;
      return;
    }
    const r=await fetch(config.supabase+'/rest/v1/rpc/cup_player_history',{method:'POST',headers:{...header,apikey:config.publishableKey},body:JSON.stringify({p_tournament:config.tournament,p_player:player}),signal});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(ticket===generation){
      const html=render(player,data,mine,verified,nickname);
      if(el.careerMarkup!==html||!quiet){el.innerHTML=html;el.careerMarkup=html;}
    }
  }catch{
    if(ticket===generation&&!quiet)el.innerHTML='<p>Статистика временно недоступна.</p>'+action('refresh','Повторить');
  }finally{
    clearTimeout(deadline);
    if(ticket===generation&&(valid(player)||verified))timer=setTimeout(()=>showCareer(el,true),45000);
  }
}
