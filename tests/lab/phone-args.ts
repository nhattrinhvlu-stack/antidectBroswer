// In ra các tham số lõi của một hồ sơ điện thoại nháp, mỗi dòng một tham số. Dùng: node tests/lab/phone-args.ts [seed]
import { engineArgs } from '../../src/core/identity.ts'; import { tempService } from '../helpers.ts';
const t = tempService([]); const p = t.svc.store.createProfile({ name: 'M', seed: Number(process.argv[2] ?? 11), device: 'android', engine: t.svc.defaultEngine() });
console.log(engineArgs(p, null, 'X', null, t.svc.phoneFonts).join('\n')); await t.dispose();
