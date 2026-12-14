// 模板：加一个 agent 工具。
// 本文件校验 scripts/agent-tools.mjs 里 agentTools 的既有约定，走一遍不会漏字段。
// 新增工具时的插入样例（复制到 agentTools 数组，再按 README 的 6 步补齐）：
//   {name:'campus_<verb>',description:'<一句话，说清 read-only 还是需要 AI grant>',
//    inputSchema:object({id:{type:'string',maxLength:100}}),method:'GET',path:'/entities/{id}'}
// 走指令流时再加 directive:'walkTo' / directiveDurationMs:15000，并同步 directiveArgs() 的 allowed。
import {agentTools} from '../agent-tools.mjs';

const problems = [];
const seen = new Set();
for (const tool of agentTools) {
  const label = tool?.name ?? '<unnamed>';
  if (seen.has(tool?.name)) problems.push(`${label}: duplicate name`);
  seen.add(tool?.name);
  if (!/^campus_[a-z][a-z0-9_]*$/.test(label)) problems.push(`${label}: name must match campus_<verb>`);
  if (typeof tool?.description !== 'string' || tool.description.length < 10) problems.push(`${label}: description too short`);
  if (tool?.inputSchema?.type !== 'object') problems.push(`${label}: inputSchema must be an object schema`);
  if (tool?.method !== 'GET' && tool?.method !== 'POST') problems.push(`${label}: method must be GET or POST`);
  if (typeof tool?.path !== 'string' || !tool.path.startsWith('/')) problems.push(`${label}: path must start with /`);
  if (tool?.directive && !Number.isInteger(tool?.directiveDurationMs)) problems.push(`${label}: directive needs directiveDurationMs`);
}

if (problems.length) {
  console.error(JSON.stringify({check: 'pattern-agent-tool', problems}, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({check: 'pattern-agent-tool', tools: agentTools.length, ok: true}));
