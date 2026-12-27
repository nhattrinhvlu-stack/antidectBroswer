// In các cờ app truyền cho lõi với một hồ sơ mẫu (không proxy). node tests/lab/args.ts [gpuMode]
import { tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts'; import { engineArgs } from '../../src/core/identity.ts';
const t = tempService(GEO_URLS); t.svc.store.gpuVendor = 'nvidia' as any;
try { const p = t.svc.store.createProfile({ name: 'A', gpuMode: (process.argv[2] ?? 'real') as any, engine: t.svc.defaultEngine(), seed: 4242 }); console.log(engineArgs(p, null, 'UD', null).join('\n')); } finally { await t.dispose(); }
