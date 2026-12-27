import assert from 'node:assert/strict'; import { test } from 'node:test'; import { attach, site, tempService } from './helpers.ts';
test('nâng lõi: cookie và localStorage còn nguyên, không cho hạ lõi', async (c) => {
  const web = await site(), t = tempService([web.url + '/geo']); try {
    const v = t.svc.engines.installed(); if (v.length < 2) return c.skip('cần hai lõi trong .data/engines'); const [neu, old] = [v[0]!, v.at(-1)!];
    const p = t.svc.store.createProfile({ name: 'U', engine: old });
    const open = async () => { const r = await t.svc.start(p.id, { automation: true }), a = await attach(r.wsEndpoint!); await a.page.goto(web.url + '/x'); return a; };
    const a = await open(); await a.page.evaluate("document.cookie='k=v1;max-age=99999';localStorage.s='v2'"); await a.page.waitForTimeout(1000); await a.b.close(); await t.svc.stop(p.id);
    t.svc.update(p.id, { engine: neu }); const b = await open();
    assert.match(await b.page.evaluate('navigator.userAgent') as string, new RegExp('Chrome/' + neu.split('.')[0])); assert.match(await b.page.evaluate('document.cookie') as string, /k=v1/); assert.equal(await b.page.evaluate('localStorage.s'), 'v2'); await b.b.close(); await t.svc.stop(p.id);
    assert.throws(() => t.svc.update(p.id, { engine: old })); console.log(old, '->', neu);
  } finally { web.close(); await t.dispose(); }
});
