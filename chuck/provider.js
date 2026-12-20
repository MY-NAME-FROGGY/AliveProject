import { config } from './config.js';
export const cloud = config.supabase+'/functions/v1/cup/v1';
export const remote = config.source === 'service' || new URLSearchParams(location.search).get('source')==='service';
const key='chuck-cup:demo:v1';
export class Provider {
  constructor(onChange){this.notify=onChange;this.stages=[];this.frames=new Map();this.current=null;this.status='Подключение';this.cursor=0;this.generation=0}
  async init(onCatalog){
    this.onCatalog=onCatalog;
    if(!remote){const r=await fetch('./demo.json');if(!r.ok)throw Error();for(const frames of await r.json()){this.stages.push(frames[0]);this.frames.set(frames[0].id,frames)}}
    addEventListener('storage',e=>{if(!remote&&e.key===key)this.demoRead()});
    addEventListener('online',()=>this.tick(true));addEventListener('offline',()=>{this.closeSocket();this.status='Нет связи';this.notify()});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)this.tick(true)});
    this.timer=setInterval(()=>this.tick(),4000);
    if(remote)await this.discover();
    else await onCatalog();
  }
  async discover(){
    if(this.discovering)return;
    this.discovering=true;
    try{
      await this.catalog();
      this.catalogAt=Date.now();
    }catch{
      this.status=navigator.onLine?'Сервис временно недоступен':'Нет связи';
      this.notify();
      return;
    }finally{this.discovering=false}
    await this.onCatalog();
  }
  async catalog(){
    const r=await fetch(cloud+'/tournaments',{signal:AbortSignal.timeout(6000)});
    if(!r.ok)throw Error();
    const rows=await r.json();
    const stages=config.tournament?rows.filter(stage=>!stage.demo&&stage.id.startsWith(config.tournament+'.')):rows;
    const changed=JSON.stringify(stages)!==JSON.stringify(this.stages);
    this.stages=stages;
    return changed;
  }
  async select(id){
    if(id===this.id&&this.current)return;
    this.generation++;this.closeSocket();this.id=id;this.current=null;this.tele=[];this.teleSeq=0;this.cursor=-1;this.status='Подключение';
    if(remote){
      await this.refresh();
      if(id!==this.id)return;
      if(this.current?.state!=='closed')this.listen();
      this.refreshAvatars();
    }else this.demoRead();
  }
  readState(){try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
  demoRead(){const frames=this.frames.get(this.id);if(!frames)return;const local=this.readState()[this.id]||{};
    this.index=Math.max(0,Math.min(frames.length-1,Number(local.index)||0));this.playing=!!local.playing;
    this.current=frames[this.index];this.paused=!!local.paused;this.status='Демо';this.notify()}
  change(action){const all=this.readState(),state=all[this.id]||{index:0},max=this.frames.get(this.id).length-1;
    if(action==='reset'){state.index=0;state.playing=false;state.paused=false}
    if(action==='pause'){state.paused=!state.paused;state.playing=false}
    if(action==='play'&&!state.paused){if(state.index>=max)state.index=0;state.playing=!state.playing;state.due=Date.now()+3500}
    if(action==='next'&&!state.paused){state.index=Math.min(max,state.index+1);state.due=Date.now()+3500;if(state.index===max)state.playing=false}
    all[this.id]=state;localStorage.setItem(key,JSON.stringify(all));this.demoRead()}
  tick(force=false){
    if(remote){
      if(!navigator.onLine||document.hidden)return;
      if(!this.id){if(force||!this.catalogAt||Date.now()-this.catalogAt>45000)return this.discover();return}
      const now=Date.now();
      if(this.current?.state!=='closed'){
        if(force||!this.subscribed||now-(this.snapshotAt||0)>45000)this.refresh();
        if(config.telemetry!==false)this.refreshTelemetry();
        if(!this.socket)this.listen();
      }
      if(!this.catalogAt||now-this.catalogAt>45000){
        this.catalogAt=now;
        this.catalog().then(changed=>{if(changed)this.notify()}).catch(()=>{});
      }
      this.refreshAvatars();
    }else if(this.playing&&(this.readState()[this.id]?.due||0)<=Date.now())this.change('next');
  }
  async refreshAvatars(){
    if(!config.avatars||!this.current||this.current.demo)return;
    const tournament=this.current.tournament;
    if(this.avatarTournament===tournament&&Date.now()-this.avatarAt<60000)return;
    this.avatarTournament=tournament;this.avatarAt=Date.now();
    try{
      const response=await fetch(cloud+'/avatars?tournament='+encodeURIComponent(tournament),{signal:AbortSignal.timeout(3000)});
      if(!response.ok)return;
      const ids=await response.json();
      if(tournament!==this.current?.tournament)return;
      const next=new Set(ids);
      const old=this.avatars||new Set();
      this.avatars=next;
      if(old.size!==next.size||ids.some(id=>!old.has(id)))this.notify();
    }catch{}
  }
  async refreshTelemetry(){const id=this.id,seq=++this.teleSeq;
    if(!this.current||this.current.demo)return;
    try{
      const r=await fetch(cloud+'/telemetry?stage='+encodeURIComponent(id),{signal:AbortSignal.timeout(3000)});
      if(!r.ok)throw Error();
      const rows=await r.json();
      if(id!==this.id||seq!==this.teleSeq||!this.current)return;
      const changed=rows.length>0||this.tele.length>0;
      this.tele=rows;
      this.current.telemetry=rows;
      if(changed&&['air','obs'].includes(new URLSearchParams(location.hash.slice(1)).get('view')||'air'))this.notify();
    }catch{if(id===this.id&&this.tele?.length)this.notify()}
  }
  async refresh(){const id=this.id,gen=this.generation,seq=this.call=(this.call||0)+1;
    try{const r=await fetch(cloud+'/stages/'+encodeURIComponent(id)+'/snapshot',{cache:'no-store',signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error();
      const s=await r.json();if(gen!==this.generation||s.id!==id||s.version<this.cursor)return;
      if(s.state==='closed'||s.rounds.at(-1)?.[0]?.winner){
        const row=this.stages.find(stage=>stage.id===s.id);
        if(row)Object.assign(row,{completed:true,updated:s.updated,version:s.version,state:s.state});
      }
      this.snapshotAt=Date.now();
      const status=s.state==='closed'?'Архив':this.subscribed?'Подключено':'HTTP · опрос';const changed=s.version!==this.cursor||status!==this.status;
      if(this.tele?.length)s.telemetry=this.tele;this.current=s;this.cursor=s.version;this.status=status;if(changed)this.notify();
    }catch{if(gen===this.generation&&seq===this.call){this.status=navigator.onLine?'Переподключение':'Нет связи';this.notify()}}}
  closeSocket(){clearInterval(this.heartbeat);this.subscribed=false;if(this.socket){this.socket.onclose=null;this.socket.close();this.socket=null}}
  listen(){if(this.socket||!navigator.onLine)return;const id=this.id,topic='realtime:cup-'+id;
    const ws=new WebSocket(config.supabase.replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(config.publishableKey)+'&vsn=1.0.0');this.socket=ws;let ref=0;
    const send=(t,event,payload)=>ws.send(JSON.stringify({topic:t,event,payload,ref:String(++ref)}));
    ws.onopen=()=>{send(topic,'phx_join',{config:{postgres_changes:[{event:'*',schema:'public',table:'cup_ticks',filter:'stage=eq.'+id}]}});this.heartbeat=setInterval(()=>{if(ws.readyState===1)send('phoenix','heartbeat',{})},25000)};
    ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.topic!==topic||id!==this.id)return;if(m.event==='phx_reply'&&m.payload.status==='ok'){this.subscribed=true;this.refresh()}if(m.event==='postgres_changes')this.refresh().then(()=>{if(this.current?.state==='closed')this.closeSocket()})};
    ws.onclose=()=>{if(this.socket===ws){this.socket=null;this.subscribed=false;clearInterval(this.heartbeat);this.refresh()}};
  }
}
