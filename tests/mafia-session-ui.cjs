const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const legacy = process.env.MAFIA_LEGACY === '1';
const screenshots = process.env.ALIVE_ARTIFACTS;
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.mp3':'audio/mpeg' };

async function main() {
    const rules = await import('../supabase/functions/mafia/engine.mjs');
    const host = 'host';
    const rooms = new Map();
    const make = (code, mode) => {
        let room = rules.createGame(code, host, 'Ведущая', 'test-media');
        for (let i=1;i<=7;i++) room = rules.joinGame(room,'p'+i, 'Игрок '+i);
        if (mode === 'hosted') room = rules.changeLobby(room,host,'settings',{...room.settings,gameMode:'hosted'});
        for (const p of room.players) p.ready = true;
        room = rules.startGame(room,host,Object.fromEntries(room.players.map(p=>[p.id,true])),Date.now(),()=>.71);
        room = rules.advance(room,room.nightStartsAt,()=>.25);
        rooms.set(code,room);
        return room;
    };
    const auto = make('AUT234','auto');
    const hosted = make('HOST24','hosted');
    const active = auto.players.find(p=>rules.publicView(auto,p.id).wake?.mine);
    assert(active, 'the seeded night must have an active player');
    const server = http.createServer(async (req,res)=>{
        try {
            const file = path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
            assert(file.startsWith(root+path.sep));
            const data = await fs.readFile(file);
            res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
            res.end(data);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    let browser, failState = null;
    const runtimeErrors = [];
    async function open({width, uid = host, code = '', fallback = false}) {
        const c = await browser.newContext({viewport:{width,height:width<600?844:920},reducedMotion:'reduce'});
        await c.addInitScript(({code})=>{
            localStorage.setItem('mafiaSignals','off');
            if(code) localStorage.setItem('mafiaRoom',code);
            Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
                throw new DOMException('Permission denied','NotAllowedError');
            }});
        },{code});
        const p=await c.newPage();
        p.on('pageerror',error=>runtimeErrors.push(error.message));
        await c.route('**/*',route=>{
            const url=new URL(route.request().url());
            if(url.origin===origin){
                if(fallback&&url.pathname.endsWith('/sound-recordings.js'))return route.fulfill({contentType:'text/javascript',body:"window.MafiaSoundRecordings={turn:'data:audio/mpeg;base64,AAAA'};"});
                return route.continue();
            }
            if(url.hostname==='cdn.jsdelivr.net'){
                const source=url.pathname.includes('supabase-js')?
                    'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'+JSON.stringify(uid)+'},access_token:"fixture"}}})}})};':
                    'window.LivekitClient={};';
                return route.fulfill({contentType:'text/javascript',body:source});
            }
            if(url.pathname==='/functions/v1/mafia'){
                const body=route.request().postDataJSON();
                if(body.op==='catalog')return route.fulfill({json:{roles:rules.ROLES,actions:rules.ACTION_LABELS,mediaConfigured:true}});
                if(body.op==='state'||body.op==='tick'){
                    if(failState?.code===body.code&&failState.uid===uid){failState=null;return route.abort('internetdisconnected');}
                    const room=rooms.get(body.code);
                    return route.fulfill({json:{game:rules.publicView(room,uid),mediaConfigured:true}});
                }
                return route.fulfill({json:{ok:true}});
            }
            return route.abort();
        });
        await p.goto(origin+'/mafia/index.html?room=HOST24');
        return {p,c};
    }
    const shot = (p,name) => screenshots ? p.screenshot({path:path.join(screenshots,'mafia-'+name+'.png'),fullPage:true}) : null;
    async function visibleInFirstViewport(p, selector) {
        const locator = p.locator(selector);
        await locator.waitFor();
        const rect=await locator.boundingBox();
        assert(rect && rect.y>=0 && rect.y+rect.height <= p.viewportSize().height, selector+' is in the first viewport');
    }
    async function checkSound(p, expectedRequest) {
        await p.locator('#soundSettings summary').click();
        const request=expectedRequest?p.waitForResponse(r=>r.url().includes('/sounds/01-your-turn.mp3')):null;
        await p.getByRole('button',{name:'Проверить звук',exact:true}).click();
        if(request)assert.equal((await request).status(),200);
        await p.waitForFunction(()=>document.querySelector('#signalStatus')?.textContent.includes('Проверка:'));
    }
    try {
        browser=await chromium.launch({channel:'chrome',headless:true});
        const entry=await open({width:390});
        await entry.p.locator('#roomCode').waitFor();
        await shot(entry.p,legacy?'before-entry-mobile':'after-entry-mobile');
        const player=await open({width:390,uid:active.id,code:auto.code});
        const moderator=await open({width:1440,uid:host,code:hosted.code});
        await player.p.locator('#wakeNotice strong').waitFor();
        await moderator.p.locator('#hostDock').waitFor();
        if (legacy) {
            assert(await entry.p.locator('#roomCode').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('.quick-guide'))&Node.DOCUMENT_POSITION_PRECEDING)));
            await shot(player.p,'before-night-mobile');
            await shot(moderator.p,'before-host-desktop');
            for(const file of ['01-your-turn.mp3','02-wake-up.mp3','03-ten-seconds.mp3','04-sleep.mp3']){
                assert.equal((await entry.p.request.get(origin+'/mafia/sounds/'+file)).status(),404);
            }
            console.log('Baseline: entry instructions precede code; four MP3 fallbacks return 404.');
            return;
        }
        assert.equal(await entry.p.locator('#roomCode').inputValue(),'HOST24');
        assert(await entry.p.locator('#roomCode').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('.quick-guide'))&Node.DOCUMENT_POSITION_FOLLOWING)));
        await visibleInFirstViewport(entry.p,'#roomCode');
        await entry.p.locator('.device-check summary').click();
        await entry.p.getByRole('button',{name:'Начать проверку'}).click();
        await entry.p.waitForFunction(()=>/Браузер не дал доступ/.test(document.querySelector('#preflightStatus')?.textContent));
        assert.equal(await entry.p.locator('#preflightVideo').isVisible(),false);
        await shot(entry.p,'after-device-denial');
        await checkSound(entry.p,false);
        const fallback=await open({width:1000,fallback:true});
        await checkSound(fallback.p,true);
        for(const file of ['02-wake-up.mp3','03-ten-seconds.mp3','04-sleep.mp3']){
            const response=await fallback.p.request.get(origin+'/mafia/sounds/'+file);
            assert.equal(response.status(),200);
            assert.equal(response.headers()['content-type'],'audio/mpeg');
        }

        for(const session of [player,moderator]){
            for(const selector of ['#phaseLabel','#phaseClock','#phasePrimary button']) await visibleInFirstViewport(session.p,selector);
            assert.match(await session.p.locator('#phaseLabel').innerText(),/Ночь/);
        }
        assert.match(await player.p.locator('#phasePrimary').innerText(),/Выбрать действие/);
        assert.match(await moderator.p.locator('#phasePrimary').innerText(),/Управлять этапом/);
        await player.p.locator('#phasePrimary button').click();
        assert.equal(await player.p.locator('#mafiaLayout').getAttribute('data-mobile-view'),'action');
        await player.p.locator('#actions').locator('button:focus, select:focus').waitFor();
        await player.p.evaluate(()=>window.scrollTo(0,0));
        rooms.set(auto.code,{...auto,deadline:Date.now()+8500});
        await player.p.getByText('Осталось 10 секунд',{exact:true}).waitFor();
        await shot(player.p,'after-night-mobile');
        await shot(moderator.p,'after-host-desktop');
        const recoveryCode=player.p.locator('#roomCodeLabel');
        failState={code:auto.code,uid:active.id};
        await player.p.getByText('Переподключение к игре…',{exact:true}).waitFor();
        assert.equal(await recoveryCode.innerText(),auto.code);
        await shot(player.p,'after-reconnect');
        await player.p.getByText('Переподключение к игре…',{exact:true}).waitFor({state:'hidden'});
        for(const [initial,session] of [[auto,player],[hosted,moderator]]){
            let next=rooms.get(initial.code);
            for(let steps=0;!['day','finished'].includes(next.phase)&&steps<25;steps++){
                next=rules.advance(next,(next.nightStartsAt||next.deadline)+1,()=>.28);
            }
            assert.equal(next.phase,'day');
            rooms.set(initial.code,next);
            await session.p.waitForFunction(()=>document.querySelector('#phaseLabel')?.textContent.includes('Общее обсуждение'));
            for(const selector of ['#phaseLabel','#phaseClock','#phasePrimary button']) await visibleInFirstViewport(session.p,selector);
        }
        await shot(player.p,'after-day-mobile');
        assert.deepEqual(runtimeErrors,[]);
        console.log('Mafia: code first, embedded and fallback audio, auto/hosted day and night, phase controls, HTTP reconnection and device denial passed on fixtures.');
    } finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
