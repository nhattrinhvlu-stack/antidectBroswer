import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Auto, RunInfo } from './auto.ts';
import type { Job, Scheduler } from './schedule.ts';
import type { Service } from './service.ts';
import type { Profile, ProfileEdit } from './types.ts';
const MAX_BODY = 50e6, EDIT = ['name', 'folder', 'tags', 'notes', 'proxyId', 'timezone', 'language', 'startUrl', 'gpuMode', 'extensions', 'engine'];
/** Báo lỗi khi viết sai tên trường. Lờ đi thì gõ nhầm proxyId là hồ sơ mở bằng IP thật. */
function known(o: any, keys: string[]) { if (typeof o !== 'object' || o === null || Array.isArray(o)) throw new Error('Nội dung gửi lên phải là một đối tượng JSON'); const bad = Object.keys(o).filter((k) => !keys.includes(k)); if (bad.length) throw new Error(`Không có trường ${bad.join(', ')}. Dùng được: ${keys.join(', ')}`); }
function edit(svc: Service, b: any): ProfileEdit {
  const e = { ...b }; if (Array.isArray(e.extensions)) e.extensions = e.extensions.join('\n');
  for (const [k, v] of Object.entries(e)) if (typeof v !== 'string' && !(k === 'proxyId' && v === null)) throw new Error(`${k} phải là chuỗi`);
  if (e.proxyId) svc.store.proxyWithSecret(e.proxyId);
  if (e.engine !== undefined && !svc.engines.installed().includes(e.engine)) throw new Error('Lõi này chưa được cài');
  for (const d of (e.extensions ?? '').split(/\r?\n/).filter((x: string) => x.trim())) if (!existsSync(join(d.trim(), 'manifest.json'))) throw new Error('Thư mục tiện ích không có manifest.json: ' + d);
  return e;
}
const password = (b: any) => { if (typeof b.password !== 'string' || !b.password) throw new Error('Thiếu password'); return b.password; };
const h = (s: string) => createHash('sha256').update(s).digest();
/** API trên máy cho script tự động hóa. Bắt buộc token; từ chối yêu cầu do trang web gửi. */
const runView = (r: RunInfo | null) => r && { script: r.script, running: r.endedAt === null, outDir: r.outDir, files: existsSync(r.outDir) ? readdirSync(r.outDir) : [], items: r.items.map((i) => ({ id: i.id, profile: i.name, state: i.state, error: i.error, result: i.result.slice(0, 4000), logs: i.logs.slice(-40) })) };
export interface McpHost { message(m: unknown): Promise<unknown>; close(): Promise<void> }
export async function startApi(svc: Service, port: number, token: string, x?: { auto: Auto; guide: string; mcp?: McpHost; sched?: Scheduler }): Promise<Server> {
  const srv = createServer(async (q, r) => {
    const send = (code: number, body: unknown) => { r.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); r.end(JSON.stringify(body)); };
    try {
      const actual = (srv.address() as { port: number }).port;
      if (![`127.0.0.1:${actual}`, `localhost:${actual}`].includes(q.headers.host ?? '') || q.headers.origin || q.headers['sec-fetch-site']) return send(403, { error: 'Không cho phép gọi từ trang web' });
      if (!timingSafeEqual(h(q.headers.authorization ?? ''), h('Bearer ' + token))) return send(401, { error: 'Thiếu hoặc sai token' });
      const url = new URL(q.url!, 'http://x'), [, v, kind = '', id, act] = url.pathname.replace(/\/+$/, '').split('/').map(decodeURIComponent), route = `${q.method} ${kind}${id ? '/:id' : ''}${act ? '/' + act : ''}`, query = url.searchParams;
      const isMcp = !!x?.mcp && url.pathname === '/mcp'; if (!isMcp && v !== 'v1') return send(404, { error: 'Không có đường dẫn này' });
      const chunks: Buffer[] = []; let size = 0; for await (const c of q) { size += c.length; if (size > MAX_BODY) return send(413, { error: 'Dữ liệu quá lớn' }); chunks.push(c); }
      const text = Buffer.concat(chunks).toString('utf8');
      if (isMcp) {
        // MCP qua HTTP (Streamable HTTP, trả JSON thẳng, không giữ phiên): AI trên máy này nối vào app mà không cần cài Node hay file nào.
        if (q.method !== 'POST') { r.writeHead(405, { allow: 'POST' }); return r.end(); }
        let m: any; try { m = JSON.parse(text); } catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON không hợp lệ' } }); }
        const out = Array.isArray(m) ? (await Promise.all(m.map((one) => x!.mcp!.message(one)))).filter(Boolean) : await x!.mcp!.message(m);
        if (!out || (Array.isArray(out) && !out.length)) { r.writeHead(202); return r.end(); }
        return send(200, out);
      } let body: any = {}; if (text.trim()) try { body = JSON.parse(text); } catch { return send(400, { error: 'Nội dung gửi lên không phải JSON hợp lệ' }); }
      const view = (p: Profile) => ({ ...p, state: svc.states()[p.id] ?? 'stopped', wsEndpoint: svc.session(p.id)?.wsEndpoint ?? null });
      switch (route) {
        case 'GET ': return send(200, { engines: svc.engines.installed(), profiles: svc.store.profiles().length, running: Object.keys(svc.states()).length });
        case 'GET engines': return send(200, svc.engines.installed());
        case 'POST stop-all': await svc.stopAll(); return send(200, { ok: true });

        case 'GET profiles': case 'GET trash': {
          known(Object.fromEntries(query), ['search', 'folder', 'tag', 'state', 'proxyId', 'limit', 'offset']);
          const low = (x: string) => x.toLocaleLowerCase('vi'), search = low(query.get('search') ?? ''), num = (k: string, d: number) => { const n = Number(query.get(k) ?? d); if (!Number.isInteger(n) || n < 0) throw new Error(`${k} phải là số nguyên không âm`); return n; };
          const eq = (k: string, val: string) => !query.has(k) || query.get(k) === val, tag = query.get('tag');
          const all = svc.store.profiles(kind === 'trash').map(view).filter((p) => low(`${p.name}\n${p.tags}\n${p.notes}`).includes(search) && eq('folder', p.folder) && eq('state', p.state) && eq('proxyId', p.proxyId ?? '') && (tag === null || p.tags.split(',').some((t) => low(t.trim()) === low(tag.trim()))));
          const from = num('offset', 0); r.setHeader('x-total-count', all.length); return send(200, all.slice(from, from + num('limit', all.length)));
        }
        case 'POST profiles': {
          known(body, [...EDIT, 'count', 'proxyIds', 'device']); const { count = 1, proxyIds, ...rest } = body;
          if (proxyIds !== undefined && (!Array.isArray(proxyIds) || !proxyIds.length || rest.proxyId)) throw new Error('proxyIds phải là danh sách có ít nhất một proxy, và không dùng cùng proxyId');
          for (const x of proxyIds ?? []) svc.store.proxyWithSecret(x);
          const made = svc.create(edit(svc, rest), count); if (proxyIds) made.forEach((p, i) => svc.update(p.id, { proxyId: proxyIds[i % proxyIds.length] }));
          return send(201, made.map((p) => view(svc.store.profile(p.id))));
        }
        case 'GET profiles/:id': return send(200, view(svc.store.profile(id!)));
        case 'PATCH profiles/:id': known(body, EDIT); return send(200, view(svc.update(id!, edit(svc, body))));
        case 'DELETE profiles/:id': svc.store.profile(id!); svc.trash(id!); return send(200, { ok: true });
        case 'POST profiles/:id/clone': return send(201, view(svc.clone(id!)));
        case 'POST profiles/:id/start': return send(200, await svc.start(id!, { automation: true }));
        case 'GET nord/countries': return send(200, await svc.nordCountries());
        case 'POST nord/assign': known(body, ['ids', 'country', 'language', 'force']); if (!Array.isArray(body.ids) || !body.ids.length || body.ids.some((i: unknown) => typeof i !== 'string')) throw new Error('ids phải là danh sách id hồ sơ'); if (typeof body.country !== 'string') throw new Error('country phải là mã nước 2 chữ, ví dụ US'); return send(200, await svc.nordAssign(body.ids, body.country, { language: typeof body.language === 'string' ? body.language : undefined, force: body.force === true }));
        case 'POST profiles/:id/kiot': known(body, ['key', 'region']); if (body.key !== undefined && typeof body.key !== 'string') throw new Error('key phải là chuỗi'); if (body.region !== undefined && typeof body.region !== 'string') throw new Error('region phải là bac, trung, nam hoặc chuỗi rỗng'); return send(200, body.key ? await svc.kiotSet(id!, body.key, body.region ?? '') : await svc.kiotSwitch(id!, body.region));
        case 'POST profiles/:id/nord': known(body, ['country', 'language']); if (typeof body.country !== 'string') throw new Error('country phải là mã nước 2 chữ, ví dụ BR'); if (body.language !== undefined && typeof body.language !== 'string') throw new Error('language phải là chuỗi'); return send(200, await svc.nordSwitch(id!, body.country, body.language));
        case 'POST profiles/:id/stop': svc.store.profile(id!); await svc.stop(id!); return send(200, { ok: true });
        case 'GET profiles/:id/cookies': return send(200, await svc.exportCookies(id!));
        case 'POST profiles/:id/cookies': svc.store.profile(id!); return send(200, { imported: await svc.importCookies(id!, typeof body.text === 'string' ? body.text : text) });

        case 'POST trash/:id/restore': svc.store.profile(id!); svc.restore(id!); return send(200, view(svc.store.profile(id!)));
        case 'DELETE trash/:id': svc.purge(id!); return send(200, { ok: true });

        case 'POST backup': { known(body, ['ids', 'password']); if (!Array.isArray(body.ids) || !body.ids.length) throw new Error('ids phải là danh sách hồ sơ'); return send(200, { data: await svc.exportBackup(body.ids, password(body)) }); }
        case 'POST restore': known(body, ['data', 'password']); return send(201, (await svc.importBackup(String(body.data ?? ''), password(body))).map((p) => view(p)));

        case 'GET proxies': return send(200, svc.store.proxies());
        case 'POST proxies': known(body, ['text', 'kind']); if (body.kind !== undefined && !['http', 'https', 'socks5'].includes(body.kind)) throw new Error('kind phải là http, https hoặc socks5'); return send(200, svc.importProxies(String(body.text ?? ''), body.kind));
        case 'GET proxies/:id': { const p = svc.store.proxies().find((x) => x.id === id); if (!p) throw new Error('Không tìm thấy proxy'); return send(200, p); }
        case 'DELETE proxies/:id': svc.store.proxyWithSecret(id!); svc.store.deleteProxy(id!); svc.onChange(); return send(200, { ok: true });
        case 'POST proxies/:id/check': return send(200, await svc.checkProxy(id!));
        // Kịch bản tự động: ai có token thì lưu và chạy được mã trên máy này.
        case 'GET scripts': case 'POST scripts': case 'GET scripts/:id': case 'POST scripts/:id/run': case 'GET run': case 'POST stop-run': {
          if (!x) return send(404, { error: 'Bản này không có phần tự động' }); const { auto } = x;
          if (route === 'GET scripts') return send(200, auto.list());
          if (route === 'GET run') return send(200, runView(auto.current()));
          if (route === 'POST stop-run') { auto.stop(); return send(200, { ok: true }); }
          if (route === 'POST scripts') { known(body, ['name', 'code', 'overwrite']); if (typeof body.code !== 'string' || (body.name !== undefined && typeof body.name !== 'string')) throw new Error('name và code phải là chuỗi'); const file = auto.saveScript(body.name ?? '', body.code, body.overwrite === true); return send(201, auto.list().find((i) => i.file === file)); }
          if (route === 'GET scripts/:id') return id === 'guide' ? send(200, { text: x.guide }) : send(200, { ...auto.list().find((i) => i.file === id), code: readFileSync(auto.path(id!), 'utf8') });
          known(body, ['profiles', 'input', 'parallel', 'closeAfter', 'timeoutMin']); if (!Array.isArray(body.profiles) || body.profiles.some((p: unknown) => typeof p !== 'string')) throw new Error('profiles phải là danh sách id hồ sơ');
          const input = body.input ?? {}; known(input, Object.keys(input)); for (const [k, v] of Object.entries(input)) if (typeof v !== 'string') throw new Error(`input.${k} phải là chuỗi`);
          return send(202, runView(auto.run(id!, body.profiles, input, { parallel: body.parallel, closeAfter: body.closeAfter, timeoutMin: body.timeoutMin })));
        }
        case 'GET schedules': case 'POST schedules': case 'PATCH schedules/:id': case 'DELETE schedules/:id': case 'POST schedules/:id/run': case 'GET jobs': case 'POST schedules-pause': case 'POST sheet-sync': {
          const s = x?.sched; if (!s) return send(404, { error: 'Bản này không có phần lịch' }); const F = ['name', 'script', 'profiles', 'input', 'from', 'to', 'days', 'everyMin', 'timeoutMin', 'enabled'];
          const job = (j: Job) => ({ id: j.id, scheduleId: j.scheduleId || null, fromSheet: !!j.sheetId, profileId: j.profileId, script: j.script, state: j.state, tries: j.tries, startedAt: j.startedAt, endedAt: j.endedAt, note: j.note, chat: j.chat || null });
          if (route === 'GET schedules') return send(200, { paused: s.paused(), limits: s.limits(), counts: s.counts(), schedules: s.list() });
          if (route === 'GET jobs') return send(200, s.jobs(1000).map(job));
          if (route === 'POST schedules') { known(body, F); return send(201, s.save({ input: {}, days: [0, 1, 2, 3, 4, 5, 6], everyMin: 0, timeoutMin: 30, enabled: true, ...body })); }
          if (route === 'PATCH schedules/:id') { known(body, F); const cur = s.list().find((i) => i.id === id); if (!cur) throw new Error('Không tìm thấy lịch'); const { id: _i, updatedAt: _u, ...old } = cur; return send(200, s.save({ ...old, ...body }, id)); }
          if (route === 'DELETE schedules/:id') { s.remove(id!); return send(200, { ok: true }); }
          if (route === 'POST schedules-pause') { known(body, ['paused']); if (typeof body.paused !== 'boolean') throw new Error('paused phải là true hoặc false'); s.setPaused(body.paused); return send(200, { ok: true }); }
          if (route === 'POST sheet-sync') { await s.sync(); return send(200, { ok: true }); }
          return send(202, { queued: s.runNow(id!) });
        }
        default: return send(404, { error: 'Không có đường dẫn này' });
      }
    } catch (e) { const m = (e as Error).message; if (!r.headersSent) send(m.startsWith('Không tìm thấy hồ sơ') || m.startsWith('Không tìm thấy proxy') || m.startsWith('Không có kịch bản') || m.startsWith('Không tìm thấy lịch') ? 404 : 400, { error: m }); }
  });
  await new Promise<void>((ok, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', ok); });
  return srv;
}
