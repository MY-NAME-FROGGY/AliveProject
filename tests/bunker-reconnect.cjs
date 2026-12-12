const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const hostId = '00000000-0000-4000-8000-000000000001';
const playerId = '00000000-0000-4000-8000-000000000002';
const roomCode = 'DEMO';
const propertyText = 'Запас пресной воды';
const legacy = process.env.BUNKER_LEGACY === '1';

function fixtureClient() {
    const user = localStorage.getItem('playerId');
    const query = payload => fetch('/__bunker_fixture', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, user })
    }).then(response => response.json());
    const client = {
        auth: { getSession: async () => ({ data: { session: { user: { id: user } } } }) },
        rpc: (rpc, args) => query({ rpc, args }),
        from(table) {
            const filters = [];
            let single = false;
            const q = { eq: (key, value) => (filters.push([key, value]), q) };
            for (const method of ['select', 'order', 'limit', 'range', 'is', 'neq', 'in', 'or']) q[method] = () => q;
            q.maybeSingle = q.single = () => (single = true, q);
            q.then = (ok, fail) => query({ table, filters, single }).then(ok, fail);
            return q;
        }
    };
    window.supabase = { createClient: () => client };
}

async function main() {
    const settings = { target_survivors: 1, allow_late_join: true, phase_seconds: { discussion: 180 } };
    const room = { code: roomCode, host_id: hostId, phase: 'game', current_phase: 'discussion',
        current_round: 1, phase_running: false, settings, nominees: [], nominations: {}, scenario_id: null };
    const players = [hostId, playerId].map((id, i) => ({ id, room_code: roomCode, name: i ? 'Игрок' : 'Ведущий',
        avatar: i ? '🐱' : '🧙', is_alive: true, is_ready: true, seat_number: i + 1, color: '#e9e3d0' }));
    const property = { id: 1, room_code: roomCode, type: 'bonus', text: propertyText, available: true, revealed: false };
    const db = { rooms: [room], players, room_bunker_properties: [property], player_cards: [
        { id: 1, room_code: roomCode, player_id: playerId, category: 'health', text: 'Здоров', revealed: true, slot: 1 }
    ] };
    let fault;
    const reads = [];
    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, 'http://localhost');
            if (url.pathname === '/__bunker_fixture') {
                let body = '';
                for await (const chunk of req) body += chunk;
                const { table, filters = [], single, user, rpc, args } = JSON.parse(body);
                let result = { data: [], error: null };
                if (table) {
                    if (table === 'rooms' || table === 'players') reads.push({ table, user, at: Date.now() });
                    if (fault?.user === user && fault.table === table) {
                        fault = null;
                        result = { data: null, error: { message: 'FetchError: temporary network failure' } };
                    } else {
                        const rows = (db[table] || []).filter(row => filters.every(([key,value]) => row[key] === value));
                        result.data = single ? rows[0] || null : rows;
                    }
                } else if (rpc === 'alive_action' && args.p_action === 'reveal_bonus' && user === hostId) {
                    property.revealed = true;
                    result.data = { text: propertyText };
                } else if (rpc === 'alive_moderate' && user === hostId) {
                    const target = db.players.find(row => row.id === args.p_target && row.room_code === args.p_code);
                    assert(target);
                    if (args.p_action === 'mute') target.is_muted = true;
                    if (args.p_action === 'unmute') target.is_muted = false;
                    if (args.p_action === 'timeout') target.timeout_until = new Date(Date.now() + args.p_seconds * 1000).toISOString();
                    if (args.p_action === 'kick') db.players = db.players.filter(row => row !== target);
                }
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify(result));
            }
            const file = path.resolve(root, '.' + url.pathname);
            assert(file.startsWith(root + path.sep));
            const type = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.webp':'image/webp' }[path.extname(file)] || 'application/octet-stream';
            res.setHeader('Content-Type', type);
            res.end(await fs.readFile(file));
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    const screenshots = process.env.ALIVE_ARTIFACTS;
    try {
        browser = await chromium.launch({ channel: 'chrome', headless: true });
        const origin = 'http://127.0.0.1:' + server.address().port;
        async function open(id, inRoom, reducedMotion = 'reduce') {
            const context = await browser.newContext({ viewport: { width: 1380, height: 900 }, reducedMotion });
            await context.addInitScript(({ id, inRoom, roomCode }) => {
                if (sessionStorage.getItem('bunker-initialized')) return;
                sessionStorage.setItem('bunker-initialized', '1');
                localStorage.setItem('playerId', id);
                if (inRoom) localStorage.setItem('currentRoomCode', roomCode);
            }, { id, inRoom, roomCode });
            await context.route('**/*', route => {
                const url = new URL(route.request().url());
                if (url.origin === origin) return route.continue();
                if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('supabase-js')) {
                    return route.fulfill({ contentType: 'text/javascript', body: '(' + fixtureClient.toString() + ')()' });
                }
                return route.abort();
            });
            const page = await context.newPage();
            const alerts = [];
            const dialogResponses = [];
            page.on('dialog', async dialog => {
                alerts.push(dialog.message());
                if (dialogResponses.length) await dialog.accept(dialogResponses.shift());
                else await dialog.dismiss();
            });
            await page.goto(origin + (legacy ? '/index.html' : '/bunker.html'));
            return { page, context, alerts, dialogResponses };
        }
        async function shot(page, name) {
            if (screenshots) await page.screenshot({ path: path.join(screenshots, 'bunker-' + name + '.png'), fullPage: true, animations: 'disabled' });
        }
        const home = await open(playerId, false, 'no-preference');
        await home.page.locator('#joinCode').waitFor();
        await shot(home.page, legacy ? 'before-home' : 'after-home');
        if (!legacy) {
            assert.equal(await home.page.getByLabel('Код комнаты').count(), 1);
            assert.equal(await home.page.getByLabel('Имя ведущего').count(), 1);
            assert.equal(await home.page.getByLabel('Ваше имя', { exact: true }).count(), 1);
            assert.equal(await home.page.getByRole('link', { name: /Мафия/ }).count(), 0);
            assert.equal(await home.page.getByRole('link', { name: 'Выбор игр' }).getAttribute('href'), './');
            const page = home.page;
            const field = page.locator('#joinCode');
            const form = page.locator('.home-room-grid .panel').filter({ has: field });
            await page.evaluate(async () => {
                const image = new Image();
                image.src = '/assets/bunker-entrance.webp';
                await image.decode();
            });
            await page.setViewportSize({ width: 390, height: 844 });
            assert((await form.getByRole('button', { name: 'Войти' }).boundingBox()).y < 740);
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            await shot(page, 'entry-mobile');
            await page.setViewportSize({ width: 1380, height: 900 });
            const button = form.getByRole('button', { name: 'Войти' });
            const fontSize = locator => locator.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
            const defaultHeight = (await form.boundingBox()).height;
            const defaultFont = await fontSize(field);
            const label = page.locator('label[for="joinCode"]');
            const defaultLabel = await fontSize(label);
            assert.notEqual(await form.evaluate(el => getComputedStyle(el).animationName), 'none');
            assert.notEqual(await button.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
            await page.locator('#bunkerPreferences summary').click();
            await page.locator('#bunkerDensity').selectOption('compact');
            assert((await form.boundingBox()).height < defaultHeight - 20, 'compact fits the entry form into visibly less space');
            await shot(page, 'entry-compact');
            await page.locator('#bunkerLarge').check();
            assert((await fontSize(field)) > defaultFont, 'entry input text grows');
            assert((await fontSize(label)) > defaultLabel, 'entry label grows');
            await page.locator('#bunkerQuiet').check();
            assert.equal(await form.evaluate(el => getComputedStyle(el).animationName), 'none');
            assert.equal(await button.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
            await shot(page, 'entry-preferences');
            await page.reload();
            await field.waitFor();
            assert((await fontSize(field)) > defaultFont);
            assert.equal(await page.locator('body').getAttribute('data-density'), 'compact');
            assert.equal(await button.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
            await page.setViewportSize({ width: 360, height: 800 });
            await page.locator('#bunkerPreferences summary').click();
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            const mobileForm = await form.boundingBox();
            const mobileSettings = await page.locator('#bunkerPreferences').boundingBox();
            assert(mobileSettings.y >= mobileForm.y + mobileForm.height, 'mobile preferences stay below the entry form');
            await shot(page, 'entry-preferences-mobile');
        }
        await home.context.close();
        const host = await open(hostId, true);
        await host.page.locator('#gamePlayersList .ptable-card').first().waitFor();
        let player = await open(playerId, true);
        await player.page.locator('#gamePlayersList .ptable-card').first().waitFor();
        if (!legacy) {
            const card = player.page.locator('#myCardPanel .prop-list li').first();
            await card.waitFor();
            const baseline = await card.evaluate(el => {
                const css = getComputedStyle(el);
                return { font: parseFloat(css.fontSize), padding: parseFloat(css.paddingTop) };
            });
            await player.page.locator('#bunkerPreferences summary').click();
            await player.page.locator('#bunkerDensity').selectOption('compact');
            await player.page.locator('#bunkerLarge').check();
            const adjusted = await card.evaluate(el => {
                const css = getComputedStyle(el);
                return { font: parseFloat(css.fontSize), padding: parseFloat(css.paddingTop) };
            });
            assert(adjusted.font > baseline.font && adjusted.padding < baseline.padding, 'preferences change the player cards');
            await player.page.locator('#bunkerPreferences summary').click();
        }
        for (const table of ['rooms', 'players']) {
            const before = reads.length;
            fault = { table, user: playerId };
            await player.page.waitForFunction(() => {
                const notice = document.getElementById('roomConnectionStatus');
                return (notice && !notice.hidden) || !!document.getElementById('joinCode');
            });
            assert(reads.slice(before).some(r => r.table === table && r.user === playerId));
            if (legacy) {
                await player.page.locator('#joinCode').waitFor();
                assert.match(player.alerts.at(-1), table === 'rooms' ? /Комната была закрыта/ : /Вас исключили/);
                await shot(player.page, 'before-failure-' + table);
                await player.context.close();
                player = await open(playerId, true);
                await player.page.locator('#gamePlayersList .ptable-card').first().waitFor();
            } else {
                assert.equal(await player.page.evaluate(() => localStorage.getItem('currentRoomCode')), roomCode);
                assert.equal(await player.page.locator('#gamePlayersList .ptable-card').count(), 1);
                assert.deepEqual(player.alerts, []);
                await shot(player.page, 'after-reconnect-' + table);
                await player.page.locator('#roomConnectionStatus').waitFor({ state: 'hidden' });
            }
        }
        if (legacy) { console.log('Baseline: one room read exits as closed; one player read exits as expelled.'); return; }
        await player.page.evaluate(() => {
            window.sameCard = document.querySelector('#gamePlayersList .ptable-card');
            window.sameOwnCard = document.querySelector('#myCardPanel li');
        });
        const shown = player.page.locator('#bunkerRevealedList').getByText(propertyText);
        assert.equal(await shown.count(), 0);
        await host.page.getByRole('tab', { name: 'Бункер', exact: true }).click();
        await player.page.getByRole('tab', { name: 'Бункер', exact: true }).click();
        await host.page.getByRole('button', { name: 'Открыть доп. свойство', exact: true }).click();
        await shown.waitFor({ timeout: 5000 });
        const stable = await player.page.evaluate(() => window.sameCard === document.querySelector('#gamePlayersList .ptable-card')
            && window.sameOwnCard === document.querySelector('#myCardPanel li'));
        assert(stable, 'polls must preserve unchanged card nodes');
        const times = reads.filter(r => r.table === 'rooms' && r.user === playerId).map(r => r.at);
        assert(times.slice(1).some((time, i) => time - times[i] >= 1750 && time - times[i] <= 2300), 'two-second polling observed');
        await shot(player.page, 'after-property');
        await shot(host.page, 'after-host');
        room.phase = 'lobby';
        const lobbyPlayer = host.page.locator('.lobby-player-card').filter({ hasText: 'Игрок' });
        await lobbyPlayer.getByRole('button', {name:'Мут',exact:true}).click();
        await lobbyPlayer.getByRole('button', {name:'Размутить',exact:true}).click();
        await lobbyPlayer.getByRole('button', {name:'Мут',exact:true}).waitFor();
        host.dialogResponses.push('60');
        await lobbyPlayer.getByRole('button', {name:'Таймаут',exact:true}).click();
        await lobbyPlayer.locator('.badge-timeout').waitFor();
        host.dialogResponses.push('');
        await lobbyPlayer.getByRole('button', {name:'Кик',exact:true}).click();
        await player.page.locator('#joinCode').waitFor();
        assert.match(player.alerts.at(-1), /Вас исключили/);
        db.rooms = [];
        await host.page.locator('#joinCode').waitFor();
        assert.match(host.alerts.at(-1), /Комната была закрыта/);
        console.log('Bunker: sync, recovery, stable cards and lobby mute, unmute, timeout, kick and closure passed in two browser contexts using one fixture.');
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
