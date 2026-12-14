// 校验 README 里引用的模板路径真的存在：改名/移动文件后，`npm run patterns` 不会指到空气。
import {existsSync, readFileSync} from 'node:fs';

const readme = new URL('./README.md', import.meta.url);
const text = readFileSync(readme, 'utf8');
const paths = new Set(text.match(/(?:scripts|src)\/[A-Za-z0-9_./-]+\.(?:ts|mjs|json|md)/g) ?? []);
const missing = [...paths].filter((p) => !p.includes('<') && !existsSync(new URL(`../../${p}`, import.meta.url)));

if (missing.length) {
  console.error(JSON.stringify({check: 'pattern-readme', missing}, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({check: 'pattern-readme', referenced: paths.size, ok: true}));
