const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const page = await browser.newPage({colorScheme:'dark',viewport:{width:1440,height:900}, reducedMotion:'no-preference'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => errors.push(r.url()));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const $ = selector => page.locator(selector);
    const click = selector => $(selector).click();
    const text = selector => $(selector).textContent();
    const visible = async selector => assert(await $(selector).isVisible(),selector);
    const ready = fn => page.waitForFunction(fn);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../components/index.html')).href);
    assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('[data-ui]')].map(el=>el.dataset.ui)).size),29);

    await ready(() => document.querySelector('canvas').dataset.running === 'true');
    await $('.scene').hover({position:{x:20,y:20}});
    await ready(() => parseFloat(document.querySelector('.scene').style.getPropertyValue('--aw-x')) < 40);
    assert(await $('canvas').evaluate(el => el.getContext('2d').getImageData(0,0,el.width,el.height).data.some(Boolean)));
    await page.emulateMedia({reducedMotion:'reduce'});
    await ready(() => document.querySelector('canvas').dataset.running === 'false' && !document.querySelector('.scene').style.backgroundImage);
    await click('[data-view="1"]');
    assert.equal(await text('#landscape'),'Дюны на закате');
    assert.equal(await $('[data-view="0"]').getAttribute('aria-pressed'),'false');
    await $('#height').press('ArrowRight');
    assert.equal(await $('#sun').getAttribute('cy'),'79');
    assert.equal(await text('output[for=height]'),'61');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await $('#theme').press('Space');
    assert.equal(await $('body').getAttribute('data-theme'),'light');
    await page.reload();
    assert.equal(await $('body').getAttribute('data-theme'),'light');
    await click('aside summary');
    assert(!await $('aside nav').isVisible());
    await click('aside summary');
    await click('.bar nav a[href="#shop"]');
    await ready(() => location.hash === '#shop' && !!document.querySelector('aside [aria-current][href="#shop"]'));

    await $('#query').fill('дюн');
    assert.equal(await $('article:visible').count(),1);
    await $('#format').selectOption('SVG');
    await visible('#empty');
    await click('#reset');
    assert.equal(await $('article:visible').count(),2);
    assert(await $('#open').isDisabled());
    await click('[data-format=SVG] button');
    assert.equal(await text('#total'),'120 ₽');
    await click('[data-format=PNG] button');
    await $('[name=plan]').last().check();
    assert.equal(await text('#total'),'400 ₽');
    await $('[aria-describedby=hint]').focus();
    await visible('#hint');
    await page.keyboard.press('Escape');
    assert(!await $('#hint').isVisible());
    await click('#open');
    await visible('dialog');
    assert.equal(await text('#summary'),'Хребет, Дюны / 400 ₽');
    await page.keyboard.press('Escape');
    await ready(() => document.activeElement.id === 'open' && !document.querySelector('dialog').open);
    await click('#clear');
    assert.equal(await text('#total'),'0 ₽');
    assert(await $('#clear').isDisabled());

    await $('#name').fill('  ');
    await click('#profile button');
    assert(await $('#name').evaluate(el => !el.validity.valid));
    await $('#name').fill('Луна');
    await $('#public').check();
    await click('#profile button');
    assert.match(await text('#notice'),/Луна/);
    assert.equal(await text('#signature'),'Луна');
    await click('[popovertarget=actions]');
    await visible('#restore');
    await click('#restore');
    assert.equal(await $('#name').inputValue(),'Гость');
    assert.equal(await text('#signature'),'');
    await $('#account h2').click({button:'right'});
    await visible('#restore');
    await page.keyboard.press('Escape');

    await click('#sort');
    await click('#sort');
    assert.equal(await text('tbody tr:first-child th'),'Дюны');
    await $('#day').fill('2026-01-21');
    await click('#refresh');
    const state = await page.evaluate(() => [
      !document.querySelector('progress').hidden,
      document.querySelector('#report').inert,
      getComputedStyle(document.querySelector('#report'),'::after').position,
      getComputedStyle(document.querySelector('#refresh svg')).animationName,
      document.querySelector('#refresh').disabled
    ]);
    assert.deepEqual(state,[true,true,'absolute','aw-spin',true]);
    await ready(() => document.querySelector('#report').getAttribute('aria-busy') === 'false');
    assert.equal(await text('caption'),'На 21.01.2026');
    assert.equal(await text('tbody tr:first-child th'),'Хребет');
    assert.equal(await text('figure label:first-of-type span'),'89%');
    assert(!await $('progress').isVisible());

    const sizes = [[320,568],[360,800],[375,812],[390,844],[412,915],[430,932],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900],[1536,864],[1920,1080],[2560,1440],[3440,1440],[3840,2160]];
    for (const theme of ['light','dark']) {
      if (theme !== await $('body').getAttribute('data-theme')) await $('#theme').press('Space');
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(overflow <= 1,theme+' '+width+' overflow '+overflow);
      }
    }
    const phone = await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    await phone.goto(page.url().split('#')[0]);
    await phone.locator('.dock a[href="#basket"]').tap();
    await phone.waitForURL(u=>u.hash==='#basket',{timeout:4000});
    await phone.locator('[data-format=PNG] button').tap();
    assert.equal(await phone.locator('#total').textContent(),'80 ₽');
    assert.deepEqual(errors,[]);
    console.log('PASS 29 component categories, 16 viewports x 2 themes (overflow), emulated touch');
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});