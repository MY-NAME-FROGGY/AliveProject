const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const games = [
    { name: 'Бункер', path: '/bunker.html', color: '#17180f', theme: 'bunker' },
    { name: 'Мафия', path: '/mafia/', color: '#1b141a', theme: 'mafia' },
    { name: 'Чак', path: '/chuck/', color: '#171817', theme: 'chuck' }
];

async function main() {
    const server = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {
            const body = await fs.readFile(file);
            const type = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
                '.svg': 'image/svg+xml', '.webp': 'image/webp' }[path.extname(file)] || 'text/plain';
            res.writeHead(200, { 'Content-Type': type }).end(body);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    let browser;
    const shot = (page, name) => process.env.ALIVE_ARTIFACTS
        ? page.screenshot({ path: path.join(process.env.ALIVE_ARTIFACTS, 'portal-' + name + '.png') })
        : null;
    try {
        browser = await chromium.launch({ channel: 'chrome', headless: true });
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const external = [];
        await page.route('**/*', route => {
            if (route.request().url().startsWith(origin + '/')) return route.continue();
            external.push(route.request().url());
            return route.abort();
        });
        assert.equal((await page.goto(origin)).status(), 200);
        assert.equal(await page.getByRole('heading', { name: 'Выберите игру' }).count(), 1);
        assert.equal(await page.getByRole('navigation', { name: 'Игры' }).getByRole('link').count(), 3);
        const pageColor = () => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--page-color').trim());
        assert.equal(await pageColor(), '#13151a');
        await shot(page, 'neutral');
        for (const game of games) {
            const link = page.getByRole('link', { name: game.name, exact: true });
            assert.equal(await link.evaluate(el => new URL(el.href).pathname), game.path);
            await link.hover();
            assert.equal(await pageColor(), game.color);
            assert.equal(await link.evaluate(el => getComputedStyle(el, '::before').opacity), '1');
            await shot(page, game.theme);
        }
        await page.mouse.move(0, 0);
        assert.equal(await pageColor(), '#13151a');
        for (const game of games) {
            await page.keyboard.press('Tab');
            const link = page.getByRole('link', { name: game.name, exact: true });
            assert(await link.evaluate(el => el.matches(':focus-visible')));
            assert.equal(await pageColor(), game.color);
        }
        await page.getByRole('link', { name: games[0].name, exact: true }).hover();
        assert.equal(await pageColor(), games[0].color, 'hover takes priority over an existing keyboard focus');
        await page.mouse.move(0, 0);
        assert.equal(await pageColor(), games[2].color);
        assert.deepEqual(external, [], 'the menu works without third-party scripts or assets');

        const mobile = await browser.newPage({
            viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true, javaScriptEnabled: false
        });
        await mobile.goto(origin);
        let lastBottom = 0;
        for (const game of games) {
            const rect = await mobile.getByRole('link', { name: game.name, exact: true }).boundingBox();
            assert(rect && rect.x >= 0 && rect.x + rect.width <= 320 && rect.y >= lastBottom);
            lastBottom = rect.y + rect.height;
        }
        await shot(mobile, 'mobile');
        for (const game of games) {
            await mobile.goto(origin);
            const response = mobile.waitForResponse(origin + game.path);
            await mobile.getByRole('link', { name: game.name, exact: true }).tap();
            assert.equal((await response).status(), 200);
            await mobile.waitForURL(origin + game.path);
            assert.equal(new URL(mobile.url()).pathname, game.path);
        }
        await mobile.getByRole('link', { name: /Выбор игр/ }).tap();
        await mobile.waitForURL(origin + '/');

        const tournament = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
        await tournament.route(origin+'/chuck/config.js', route => route.fulfill({
            contentType: 'text/javascript', body: 'export const config={source:"demo",supabase:"",avatars:false};'
        }));
        await tournament.route(origin+'/chuck/demo.json', route => route.fulfill({ json: [[{
            id: 'chuck.single.1', tournament: 'chuck', mode: 'single', title: 'Тестовый этап',
            state: 'running', demo: true, rounds: [], teams: [], players: [], battles: [], standings: []
        }]] }));
        await tournament.goto(origin+'/chuck/');
        await tournament.getByRole('heading', { name: 'Турнирный эфир' }).waitFor();
        const back = tournament.getByRole('navigation', { name: 'Разделы турнира' }).getByRole('link', { name: /Выбор игр/ });
        assert.equal(await back.getAttribute('href'), '/');
        const bounds = await back.boundingBox();
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 360);
        await shot(tournament, 'chuck-return-mobile');
        await back.tap();
        await tournament.waitForURL(origin+'/');
        console.log('Portal passed: theme controls, touch layout, three direct destinations and returning from Chuck with or without JavaScript.');
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
