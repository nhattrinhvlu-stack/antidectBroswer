import { useState } from 'react';
import type { ExtInfo } from '../core/extensions.ts';
import { call, Modal, run, toast, type State } from './ui.tsx';

const Rights = ({ list }: { list: string[] }) => (list.length ? <ul>{list.map((w) => <li key={w}>{w}</li>)}</ul> : <p>Không đòi quyền đặc biệt nào.</p>);
function Assign({ st, x, onClose }: { st: State; x: ExtInfo; onClose(): void }) {
  const mine = st.profiles.filter((p) => !p.phone), has = (e: string) => e.split(/\r?\n/).some((l) => l.trim().toLowerCase() === x.dir.toLowerCase());
  const [sel, setSel] = useState(new Set(mine.filter((p) => has(p.extensions)).map((p) => p.id))), [folder, setFolder] = useState('*');
  const folders = [...new Set(mine.map((p) => p.folder))].sort((a, b) => a.localeCompare(b, 'vi')), list = mine.filter((p) => folder === '*' || p.folder === folder), all = list.length > 0 && list.every((p) => sel.has(p.id));
  return <Modal title={`Gắn ${x.name} vào hồ sơ`} submit={`Lưu: ${sel.size} hồ sơ`} onClose={onClose} onSubmit={() => run(async () => { const r = await call('extAssign', x.id, [...sel]); toast(`Đã gắn thêm ${r.added}, gỡ ${r.removed} hồ sơ. Hồ sơ đang mở phải đóng rồi mở lại.`); })}>
    <div><b>Trong các hồ sơ được gắn, tiện ích này có thể:</b><Rights list={x.warnings} /></div>
    <label>Thư mục hồ sơ<select aria-label="Thư mục hồ sơ của tiện ích" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="*">Tất cả</option>{folders.map((f) => <option key={f} value={f}>{f || 'Chưa phân thư mục'}</option>)}</select></label>
    <div className="pick" role="group" aria-label="Chọn hồ sơ cho tiện ích"><label className="ck"><input type="checkbox" checked={all} onChange={() => { const n = new Set(sel); for (const p of list) if (all) n.delete(p.id); else n.add(p.id); setSel(n); }} /><b>Chọn cả {list.length} hồ sơ</b></label>{list.map((p) => <label className="ck" key={p.id}><input type="checkbox" aria-label={'Tiện ích cho ' + p.name} checked={sel.has(p.id)} onChange={() => { const n = new Set(sel); if (!n.delete(p.id)) n.add(p.id); setSel(n); }} />{p.name}</label>)}</div>
  </Modal>;
}
export function ExtensionsPage({ st }: { st: State }) {
  const [link, setLink] = useState(''), [busy, setBusy] = useState(''), [pick, setPick] = useState<string | null>(null), [ask, setAsk] = useState<{ x: ExtInfo; version: string; added: string[] } | null>(null), cur = st.exts.find((x) => x.id === pick);
  const work = async (what: string, fn: () => Promise<unknown>) => { setBusy(what); await run(fn); setBusy(''); };
  return <><h2>Tiện ích</h2>
    <div className="card"><h3>Thêm từ cửa hàng Chrome</h3><p>Mở trang của tiện ích trên chromewebstore.google.com, chép địa chỉ rồi dán vào đây. App tải về, kiểm tra chữ ký của cửa hàng rồi giải nén. Trong hồ sơ, cửa hàng báo phải cài Chrome là bình thường: cứ cài ở đây.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void work('add', async () => { const x = await call('extAdd', link); setLink(''); setPick(x.id); toast(`Đã tải ${x.name} ${x.version}. Chọn hồ sơ để gắn.`); }); }}><input aria-label="Link tiện ích" placeholder="https://chromewebstore.google.com/detail/..." value={link} onChange={(e) => setLink(e.target.value)} style={{ flex: 1 }} /><button className="b p" disabled={!link.trim() || !!busy}>{busy === 'add' ? 'Đang tải' : 'Tải về'}</button></form></div>
    {!st.exts.length ? <div className="empty"><b>Chưa có tiện ích nào</b><p>Tiện ích tải về nằm ở đây và chỉ chạy trong các hồ sơ bạn gắn.</p></div> :
      <table><thead><tr><th>Tiện ích</th><th>Quyền</th><th>Hồ sơ</th><th /></tr></thead><tbody>{st.exts.map((x) => <tr key={x.id}><td>{x.name}<span className="s">Bản {x.version}</span></td><td><span className="s">{x.warnings.join(' · ') || 'Không đòi quyền đặc biệt'}</span></td><td>{x.profiles}</td><td className="w"><button className="b" onClick={() => setPick(x.id)}>Gắn vào hồ sơ</button><button className="b" disabled={!!busy} onClick={() => work(x.id, async () => { const v = await call('extCheck', x.id); if (!v) return toast('Đang dùng bản mới nhất'); const r = await call('extUpdate', x.id, false); if (r.added.length) setAsk({ x, ...r }); else toast(`Đã cập nhật ${x.name} lên ${r.version}`); })}>{busy === x.id ? 'Đang kiểm tra' : 'Cập nhật'}</button><button className="b d" disabled={!!busy} onClick={() => run(() => call('extDelete', x.id))}>Xóa</button></td></tr>)}</tbody></table>}
    <p className="dim">Tiện ích không tự cập nhật, hãy bấm Cập nhật khi cần. Trang web có thể nhận ra một số tiện ích, nên chỉ gắn cái thật sự dùng.</p>
    {cur && <Assign key={cur.id} st={st} x={cur} onClose={() => setPick(null)} />}
    {ask && <Modal title={`${ask.x.name} ${ask.version} đòi thêm quyền`} submit="Đồng ý và cập nhật" onClose={() => setAsk(null)} onSubmit={() => run(() => call('extUpdate', ask.x.id, true), 'Đã cập nhật')}><Rights list={ask.added} /></Modal>}</>;
}
