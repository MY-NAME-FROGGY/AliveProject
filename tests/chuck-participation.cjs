const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(5000);
  page.on('pageerror', err => errors.push(err.message));
  const origin = 'http://localhost:7123/chuck/';
  const root = path.join(__dirname, '../chuck');
  const shot = name => process.env.ALIVE_ARTIFACTS && page.screenshot({
    path: path.join(process.env.ALIVE_ARTIFACTS, name + '.png'), fullPage: true
  });
  const stage = {
    id: 'chuck.single.1', tournament: 'chuck', mode: 'single', title: 'Тестовый этап',
    state: 'running', demo: true, rounds: [], teams: [], players: [], battles: [], standings: [],
    rules: {damage_percent:100, frag:300, win:3000, draw:0, loss:0, limit:3, min_tier:6, max_tier:10, min_damage:0, gameplay:[0]}
  };
  let fail = false;
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:{
    writeText: async value => { window.copied = value; }
  }}));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.href.startsWith(origin)) return route.abort();
    const file = url.pathname.slice('/chuck/'.length) || 'index.html';
    if (file === 'config.js') return route.fulfill({ contentType:'text/javascript',
      body:'export const config={accounts:false, source:"demo", supabase:"", avatars:false}' });
    if (file === 'demo.json') return fail ? route.abort() : route.fulfill({json:[[stage]]});
    if (!/^[\w.-]+$/.test(file)) return route.abort();
    return route.fulfill({ path: path.join(root, file) });
  });
  try {
    await page.goto(origin+'#view=rules');
    const guide = page.locator('.join-guide');
    await page.getByRole('link',{name:/Регистрация и установка личного мода/}).click();
    await guide.waitFor();
    assert.match(page.url(), /format=single/);
    const format = page.locator('.format-guide');
    for (const [mode, label, expected] of [['single','1×1','Записаться в 1×1'], ['trio','3×3','двух игроков'], ['duo','2×2','Напарник открывает']]) {
      await format.getByText(label,{exact:true}).click();
      await format.locator('[aria-current]').filter({hasText:label}).waitFor();
      const text = await guide.innerText();
      assert.equal(await guide.locator('a[href*="link.html"]').getAttribute('href'),'./link.html?format='+mode);
      for (const phrase of [expected,'Регистрация и мод','Скачать мой мод','mods/2.4.2.2/','60 минут','Подключить','Левый Alt','F7']) assert(text.includes(phrase),phrase);
      assert.doesNotMatch(text,/Connect_Chuck_Cup|connection\.json|\/connect/);
      assert.equal(await guide.locator('.join-steps li').count(),3);
      await page.locator('[data-action=copy]').click();
      assert.equal(await page.evaluate(()=>window.copied),page.url());
      const help=guide.locator('details').filter({hasText:'резервное подключение'});
      await help.locator('summary').click();
      await help.locator('button').last().click();
      assert.equal(await page.evaluate(()=>window.copied),'/connect mode:'+mode);
      await help.locator('summary').click();
      const awards=guide.locator('details').filter({hasText:'Какие роли'});
      await awards.locator('summary').click();
      assert((await awards.innerText()).includes('Чак · победитель '+label));
      await awards.locator('summary').click();
    }
    await page.reload();
    await guide.waitFor();
    assert.equal(await format.locator('[aria-current]').innerText(),'2×2');
    await page.evaluate(()=>scrollTo(0,0));
    await shot('chuck-duo-desktop');
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({width,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
      if (width===390) await shot('chuck-duo-mobile');
    }
    await page.getByRole('link',{name:'Эфир',exact:true}).click();
    await page.locator('.hero').waitFor();
    await page.locator('.join-link').click();
    await guide.waitFor();
    assert.match(page.url(),/format=single/);
    fail=true;
    await page.goto(origin+'?offline#view=account&format=trio');
    await guide.waitFor();
    assert.match(await guide.innerText(), /Капитан выбирает двух игроков/);
    assert.deepEqual(errors,[]);
    console.log('Chuck participation passed: registration, three formats, rules and broadcast, activation, copy, awards, 320–1440px, failed catalog.');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
