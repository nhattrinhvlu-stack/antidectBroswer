import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = (pw: string, salt: Buffer) => (promisify(scrypt) as any)(pw.normalize(), salt, 32, { N: 2 ** 16, r: 8, p: 1, maxmem: 2 ** 27 }) as Promise<Buffer>;
export async function encryptBackup(data: unknown, password: string): Promise<string> {
  if (password.length < 8) throw new Error('Mật khẩu sao lưu cần ít nhất 8 ký tự');
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', await kdf(password, salt), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return JSON.stringify({ format: 'antidetect-backup', v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), body: body.toString('base64') });
}
export async function decryptBackup(text: string, password: string): Promise<any[]> {
  let j: any; try { j = JSON.parse(text); } catch { throw new Error('Đây không phải file sao lưu'); }
  if (j.format !== 'antidetect-backup' || j.v !== 1) throw new Error('Đây không phải file sao lưu của app');
  const b = (k: string) => Buffer.from(j[k], 'base64'), tag = b('tag'); if (tag.length !== 16) throw new Error('File sao lưu bị hỏng');
  const d = createDecipheriv('aes-256-gcm', await kdf(password, b('salt')), b('iv')); d.setAuthTag(tag);
  try { return JSON.parse(Buffer.concat([d.update(b('body')), d.final()]).toString('utf8')); } catch { throw new Error('Sai mật khẩu hoặc file sao lưu bị hỏng'); }
}
