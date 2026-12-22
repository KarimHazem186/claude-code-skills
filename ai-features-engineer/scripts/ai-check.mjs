#!/usr/bin/env node
// ai-check.mjs: part of the ai-features-engineer skill.
// READ-ONLY. Scans a JS/TS project for AI-feature mistakes AI-written code often has:
// LLM provider keys in client code or public env vars, model calls from the browser, calls without
// an output cap, tool-call loops without a step limit, user input inside the system prompt, model
// output rendered as raw HTML, vector search without a tenant/user filter, AI routes without auth or
// rate limit, chat history taken from the browser and sent to the model as-is, full prompts logged,
// and model calls inside loops over records.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/ai-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Provider dashboards (usage limits, key restrictions) and RLS
// policies applied outside the repo can't be seen from here.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', '.output', '.expo', '.cache']);

// ------------------------------------------------------------------ files
const files = [];
(function walk(dir, depth = 0) {
  if (depth > 10) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else if (e.isFile()) files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { const s = fs.statSync(f); return s.size > 1_500_000 ? '' : fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|svelte)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?|evals?)\//.test(r);
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });

let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const spa = !deps.next && !deps.nuxt && !!(deps.vite || deps['react-scripts'] || deps.expo || deps['react-native']);

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, text: mask(String(text).replace(/\s+/g, ' ').trim()).slice(0, 120) });
}

// Never print anything that could be a secret value: auth headers, long key-like tokens.
function mask(t) {
  return t.replace(/\b(Token|Bearer|Basic)\s+[^\s'"`,)]+/gi, '$1 ***')
    .replace(/[A-Za-z0-9_\-]{20,}/g, (w) => (/[a-z]/.test(w) && /\d/.test(w) ? '***' : w));
}

// Strip comments (keep strings and line numbers) so commented-out code doesn't count.
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}

// Text of a call's arguments: from the "(" at idx to its matching ")".
function callArgs(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length && i < openIdx + 6000; i++) {
    const c = src[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(openIdx, i + 1); }
  }
  return src.slice(openIdx, openIdx + 1500);
}
// Body of a block starting at the first "{" at or after idx.
function blockAt(src, idx) {
  const open = src.indexOf('{', idx);
  if (open < 0 || open - idx > 200) return '';
  return callArgs(src, open);
}

// ------------------------------------------------------------------ patterns
const AI_PKG = /^(openai|@anthropic-ai\/sdk|@google\/genai|@google\/generative-ai|groq-sdk|@mistralai\/mistralai|cohere-ai|together-ai|replicate|@huggingface\/inference|@ai-sdk\/(openai|anthropic|google|mistral|groq|cohere|deepseek|xai|amazon-bedrock|azure)|@langchain\/(openai|anthropic|google-genai)|@pinecone-database\/pinecone)$/;
const AI_HOST = /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.groq\.com|openrouter\.ai\/api|api\.mistral\.ai|api\.deepseek\.com|api\.together\.xyz|api\.cohere\.(ai|com)|api\.x\.ai/;
const CHAT_CALL = /\b(?:chat\s*\.\s*completions\s*\.\s*create|responses\s*\.\s*create|messages\s*\.\s*create|messages\s*\.\s*stream|generateText|streamText|generateObject|streamObject|generateContent|generateContentStream)\s*\(/g;
const OUTPUT_CAP = /max_tokens|max_completion_tokens|max_output_tokens|maxTokens|maxOutputTokens|maxCompletionTokens|max_new_tokens|num_predict|maxOutput\b/;
// AI provider env var names (Supabase anon / Firebase / Maps keys are public by design and not this skill's business).
const AI_VAR = /OPENAI|ANTHROPIC|CLAUDE|GEMINI|GOOGLE_AI|GOOGLE_GENERATIVE|GENAI|GROQ|MISTRAL|COHERE|DEEPSEEK|OPENROUTER|TOGETHER|PERPLEXITY|XAI|HUGGING|HF_|REPLICATE|PINECONE|VOYAGE|LLM|(^|_)AI_/;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_|NUXT_PUBLIC_)/;

const isClient = (r, src) => /^\s*(['"])use client\1/m.test(src.slice(0, 300)) || /\.(vue|svelte)$/.test(r) && !/(^|\/)server\//.test(r)
  || (spa && !/(^|\/)(server|api|functions|backend|supabase|scripts)\//.test(r) && !/(^|\/)(vite|metro|babel|app)\.config\./.test(r));
const isServerEntry = (r, src) => /(^|\/)route\.[cm]?[jt]s$/.test(r) || /(^|\/)pages\/api\//.test(r) || /^\s*(['"])use server\1/m.test(src.slice(0, 300))
  || /\b(app|router)\.(post|get|all|put)\s*\(/.test(src) || /@(Post|Get)\s*\(/.test(src) || /(^|\/)supabase\/functions\//.test(r) || /Deno\.serve\s*\(/.test(src);

// Resolve local imports so a route that calls lib/ai.ts counts as an AI route.
const noExt = (r) => r.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/index$/, '');
const byModule = new Map(code.map((c) => [noExt(c.r), c]));
function localImports(r, src) {
  const out = [];
  for (const m of src.matchAll(/(?:import[^'"`]*from\s*|import\s*\(\s*|require\s*\(\s*)['"`]([^'"`]+)['"`]/g)) {
    const s = m[1];
    let cands = [];
    if (s.startsWith('@/') || s.startsWith('~/')) cands = [s.slice(2), 'src/' + s.slice(2)];
    else if (s.startsWith('.')) cands = [path.posix.normalize(path.posix.join(path.posix.dirname(r), s))];
    for (const c of cands) { const hit = byModule.get(noExt(c)); if (hit) out.push(hit); }
  }
  return out;
}

const hasChatCall = (src) => { CHAT_CALL.lastIndex = 0; return CHAT_CALL.test(src) || (AI_HOST.test(src) && /fetch\s*\(/.test(src)); };
const aiModuleSet = new Set(code.filter((c) => hasChatCall(c.src)).map((c) => c.r));
const middleware = code.filter((c) => /(^|\/)(src\/)?(middleware|proxy)\.[cm]?[jt]s$/.test(c.r)).map((c) => c.src).join('\n');
const RATE = /rate_?limit|ratelimit|Ratelimit|limiter|throttle|upstash|slowDown|express-rate-limit|assertBudget|checkQuota|quota|usageLimit|tooManyRequests|\b429\b/i;
const AUTH = /getUser\s*\(|getSession\s*\(|getServerSession|\bauth\s*\(\s*\)|currentUser\s*\(|requireUser|requireAuth|verifyToken|verifyIdToken|getAuth\s*\(|clerk|withAuth|isAuthenticated|req\.user\b|ctx\.user\b|session\?*\.user/;

let aiFilesCount = 0;
const providersSeen = new Set();
for (const [d, n] of [['openai', 'OpenAI'], ['@anthropic-ai/sdk', 'Anthropic'], ['@google/genai', 'Google'], ['@google/generative-ai', 'Google'], ['ai', 'Vercel AI SDK'], ['groq-sdk', 'Groq'], ['@mistralai/mistralai', 'Mistral'], ['langchain', 'LangChain'], ['@pinecone-database/pinecone', 'Pinecone']]) if (deps[d]) providersSeen.add(n);
const modelLiterals = new Map(); // literal -> Set(files)

for (const { r, raw, src } of code) {
  const client = isClient(r, src);
  const chatty = hasChatCall(src);
  if (chatty) aiFilesCount++;

  // ---------------------------------------------------------------- 1. keys and browser calls
  if (/dangerouslyAllowBrowser\s*:\s*true/.test(src)) {
    const i = src.search(/dangerouslyAllowBrowser\s*:\s*true/);
    add('browser-sdk-allowed', 'Critical', 'The provider SDK is told to run in the browser (dangerouslyAllowBrowser): the API key ships to every visitor. Call the model from a server route and rotate the key.', `${r}:${lineOf(src, i)}`, 'dangerouslyAllowBrowser: true');
  }
  if (client) {
    for (const m of src.matchAll(/(?:import[^'"`]*from\s*|require\s*\(\s*)['"`]([^'"`]+)['"`]/g))
      if (AI_PKG.test(m[1])) add('ai-sdk-in-client', 'Critical', 'An AI provider SDK is imported in client code: the call (and its key) runs in the browser, so anyone can reuse your key and your bill. Move the call to a server route; client hooks like useChat that call your own route are fine.', `${r}:${lineOf(src, m.index)}`, m[1]);
    // a client file importing a local helper (not itself marked client) that imports an AI SDK
    for (const m of src.matchAll(/import[^'"`]*from\s*['"`]((?:@\/|~\/|\.)[^'"`]+)['"`]/g)) {
      const h = localImports(r, m[0])[0];
      if (!h || isClient(h.r, h.src)) continue;
      const sdk = [...h.src.matchAll(/(?:import[^'"`]*from\s*|require\s*\(\s*)['"`]([^'"`]+)['"`]/g)].find((x) => AI_PKG.test(x[1]));
      if (sdk) add('ai-sdk-in-client', 'Critical', 'An AI provider SDK is imported in client code: the call (and its key) runs in the browser, so anyone can reuse your key and your bill. Move the call to a server route; client hooks like useChat that call your own route are fine.', `${r}:${lineOf(src, m.index)}`, `${sdk[1]} via ${h.r}`);
    }
    for (const m of src.matchAll(/fetch\s*\(\s*['"`]([^'"`]*)/g))
      if (AI_HOST.test(m[1])) add('ai-call-from-browser', 'Critical', 'Client code calls the AI provider API directly: the key must be in the browser for this to work. Call your own server route instead.', `${r}:${lineOf(src, m.index)}`, m[1].replace(/\?.*/, ''));
    for (const m of src.matchAll(/(?:process\.env|import\.meta\.env)\.(\w+)/g))
      if (AI_VAR.test(m[1]) && /KEY|TOKEN|SECRET/.test(m[1])) add('ai-key-in-client', 'Critical', 'Client code reads an AI provider key: it is bundled into the browser (or "fixed" later by adding a public prefix). Keep AI keys server-only.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  for (const m of src.matchAll(/(?:process\.env|import\.meta\.env)\.(\w+)/g)) {
    const v = m[1];
    if (PUBLIC_PREFIX.test(v) && AI_VAR.test(v.replace(PUBLIC_PREFIX, '')) && /KEY|TOKEN|SECRET/.test(v))
      add('ai-key-public-env', 'Critical', 'An AI provider key has a public prefix (NEXT_PUBLIC_/VITE_/EXPO_PUBLIC_…): it is bundled into the browser or app for anyone to read. Rename it without the prefix, use it only on the server, and rotate it.', `${r}:${lineOf(src, m.index)}`, v);
  }
  for (const m of raw.matchAll(/\b(sk-ant-[A-Za-z0-9_\-]{20,}|sk-proj-[A-Za-z0-9_\-]{20,}|sk-[A-Za-z0-9]{32,}|gsk_[A-Za-z0-9]{20,}|r8_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,})/g))
    add('hardcoded-ai-key', 'Critical', 'An AI provider key is written in the code (value not shown). Rotate it in the provider dashboard now, then read it from a server-only env var.', `${r}:${lineOf(raw, m.index)}`, m[1].slice(0, m[1].indexOf('-') > 0 && m[1].indexOf('-') < 8 ? m[1].indexOf('-') + 1 : 3) + '… (hidden)');

  // model id literals (counted, not judged)
  for (const m of src.matchAll(/\bmodel\s*:\s*['"`]([A-Za-z][\w.:\-/]{2,60})['"`]/g)) {
    if (!modelLiterals.has(m[1])) modelLiterals.set(m[1], new Set());
    modelLiterals.get(m[1]).add(`${r}:${lineOf(src, m.index)}`);
  }

  if (!chatty) continue;

  // ---------------------------------------------------------------- 2. output cap, loops
  CHAT_CALL.lastIndex = 0;
  for (const m of src.matchAll(CHAT_CALL)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    if (!OUTPUT_CAP.test(a) && !/\.\.\.\s*\w*(opts|options|config|defaults|params|settings)\b/i.test(a))
      add('no-output-cap', 'High', 'Model call without an output cap: one answer can run long and cost far more than expected (and loops multiply it). Set the provider\'s output-token cap on every call (name differs by SDK; check current docs).', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\s*\($/, ''));
  }
  // model calls inside loops over records
  for (const m of src.matchAll(/\bfor\s*(await\s*)?\(|\.(map|forEach|flatMap)\s*\(\s*(async\s*)?\(?[\w\s,{}]*\)?\s*=>/g)) {
    const body = blockAt(src, m.index + m[0].length - 1);
    if (!body) continue;
    CHAT_CALL.lastIndex = 0;
    if (CHAT_CALL.test(body)) {
      const isAgentLoop = /tool_calls|tool_use|toolCalls|stop_reason|finish_reason/.test(body);
      if (!isAgentLoop) add('model-call-in-loop', 'High', 'A model call runs inside a loop over records: cost and time grow with every row (and a big table means a big bill in one request). Move it to a queued background job with a budget, batch it, or use a smaller model; never in a user request.', `${r}:${lineOf(src, m.index)}`, m[0].trim());
    }
  }
  // agent/tool loops without a step limit
  for (const m of src.matchAll(/\bwhile\s*\(\s*(true|1|!done|!finished|running)\s*\)|\bfor\s*\(\s*;\s*;\s*\)/g)) {
    const body = blockAt(src, m.index + m[0].length);
    if (/tool_calls|tool_use|toolCalls|stop_reason|finish_reason|tools?\s*:/.test(body) && !/max_?steps|maxSteps|MAX_STEPS|maxIterations|MAX_ITERATIONS|stepCountIs|stopWhen|\b(step|steps|iteration|iterations|turns?|i)\s*(\+\+|>=|>|<)/i.test(body))
      add('unbounded-tool-loop', 'High', 'A tool-calling loop has no step limit: a confused or manipulated model can call tools forever, burning money and repeating actions. Cap the number of steps and the cost per task, then stop and hand over to a human.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // ---------------------------------------------------------------- 3. prompts
  const SYS = /role\s*:\s*['"`](system|developer)['"`]\s*,\s*content\s*:\s*|\b(system|instructions|systemPrompt|systemInstruction)\s*:\s*|\b(?:const|let|var)\s+(system|systemPrompt|systemMessage|instructions)\s*=\s*/g;
  for (const m of src.matchAll(SYS)) {
    const start = m.index + m[0].length;
    const val = src.slice(start, start + 1500);
    let expr = '';
    if (val[0] === '`') { const end = val.indexOf('`', 1); expr = val.slice(0, end > 0 ? end + 1 : 600); }
    else { const end = val.search(/[,\n}]\s*(\w+\s*:|$)|\n/); expr = val.slice(0, end > 0 ? end : 300); }
    const interps = [...expr.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]);
    const concat = expr[0] !== '`' ? expr.split('+').slice(1).map((s) => s.trim()) : [];
    const parts = [...interps, ...concat];
    const USERISH = /\b(body|input|message|messages|msg|query|question|prompt|req|request|userText|userInput|userMessage|searchParams|params|formData|text)\b/;
    const RETRIEVED = /chunk|docs?\b|documents?|context|sources?|retriev|matches|results/i;
    const user = parts.find((p) => USERISH.test(p) && !RETRIEVED.test(p) && !/\b(lang|language|locale|today|date|now|tenantName|companyName|botName)\b/.test(p));
    if (user) add('user-input-in-system-prompt', 'High', 'User input is placed inside the system prompt: the user can rewrite the bot\'s rules ("ignore previous instructions…"). Keep the system prompt fixed and pass user text in the user message, delimited and labelled as data.', `${r}:${lineOf(src, m.index)}`, '${' + user.trim().slice(0, 40) + '}');
    else {
      const retrieved = parts.find((p) => /chunk|docs?\b|documents?|context|sources?|retriev|matches|results/i.test(p));
      if (retrieved) add('retrieved-text-in-system-prompt', 'Medium', 'Retrieved document text is placed inside the system prompt, where instructions hidden in a document carry the most weight. Put it in the user message inside delimiters, introduced as data, not instructions.', `${r}:${lineOf(src, m.index)}`, '${' + retrieved.trim().slice(0, 40) + '}');
    }
    const sec = parts.find((p) => /process\.env\.\w*(KEY|SECRET|TOKEN|PASSWORD)/.test(p));
    if (sec) add('secret-in-prompt', 'High', 'A secret env value is placed in the prompt: assume prompts can be extracted by users. Never put keys, passwords or connection strings in prompts.', `${r}:${lineOf(src, m.index)}`, sec.match(/process\.env\.\w+/)[0]);
  }

  // ---------------------------------------------------------------- 4. logging full prompts
  for (const m of src.matchAll(/(console\.(log|info|debug|warn)|logger\.\w+|log\.\w+)\s*\(([^\n]*)/g)) {
    if (/\b(messages|prompt|history|conversation|req\.body|body|userMessage|completion\.choices|response\.text|content)\b/.test(m[3]) && !/\b(err|error|e)\b\s*\)?\s*$/.test(m[3].trim().replace(/\);?$/, '')))
      add('prompt-logged', 'Medium', 'Full prompts/messages are logged: AI logs quietly become a copy of customers\' personal data with no retention. Log metadata (user id, model, tokens, latency, cost) and keep transcripts, if needed, in a restricted table with a retention period.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
}

// ------------------------------------------------------------------ AI routes: auth and rate limit
for (const c of code) {
  if (!isServerEntry(c.r, c.src) || isClient(c.r, c.src)) continue;
  const helpers = localImports(c.r, c.src).filter((h) => aiModuleSet.has(h.r));
  if (!aiModuleSet.has(c.r) && !helpers.length) continue;
  const scope = c.src + '\n' + helpers.map((h) => h.src).join('\n');
  if (!RATE.test(scope) && !RATE.test(middleware))
    add('ai-route-no-rate-limit', 'High', 'AI route without a per-user rate limit or budget check: one script (or one excited user) can call it thousands of times on your bill. Add a per-user/IP limit and a daily/monthly spend cap before calling the model.', c.r);
  const limited = RATE.test(scope) || RATE.test(middleware);
  if (!AUTH.test(scope) && !AUTH.test(middleware) && limited)
    add('ai-route-public', 'Low', 'Public AI route (a rate limit was found, no auth): fine for a public bot, as long as the limit is strict, a spend cap exists and the bot only sees public data.', c.r);
  else if (!AUTH.test(scope) && !AUTH.test(middleware))
    add('ai-route-no-auth', 'High', 'AI route without an auth check: anyone on the internet can use your model through it. Require a session (or, for a public bot, a strict anonymous limit) before calling the model.', c.r);

  // the whole chat history comes from the browser and goes to the model as-is
  const src = c.src;
  const fromReq = /(?:const|let|var)\s*\{[^}]*\bmessages\b(?!\s*:)[^}]*\}\s*(?::\s*[^=;]+?)?\s*=\s*(?:await\s+)?(?:req|request|c\.req)\.json\(\)|(?:const|let|var)\s*\{[^}]*\bmessages\b(?!\s*:)[^}]*\}\s*(?::\s*[^=;]+?)?\s*=\s*(?:body|input|payload|data)\b/.test(src)
    || /\(\s*await\s+(?:req|request)\.json\(\)\s*\)\.messages\b|\b(?:body|input|payload)\.messages\b/.test(src);
  if (fromReq) {
    const names = new Set(['messages', 'body\\.messages', 'input\\.messages', 'payload\\.messages']);
    // aliases: convo = messages / messages.slice(-10) / [...messages] (not messages.at(-1) or messages[i])
    for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:\[\s*\.\.\.\s*)?(?:body\.|input\.|payload\.)?messages\b(?!\s*(?:\[|\.(?:at|length|find|pop|shift)\b))/g)) names.add(m[1]);
    const alt = [...names].join('|');
    const use = new RegExp(String.raw`\bmessages\s*:\s*(?:\[\s*\.\.\.\s*)?(?:${alt})\b(?!\s*(?:\[|\.(?:at|length|find|pop|shift)\b))|[{,]\s*messages\s*[,}]|\.\.\.\s*(?:${alt})\b(?!\s*(?:\[|\.(?:at|length|find|pop|shift)\b))|convertTo\w*Messages\s*\(\s*(?:${alt})\s*\)`);
    const noDecl = src.replace(/(?:const|let|var)\s*\{[^}]*\}\s*(?::\s*[^=;]+?)?\s*=/g, (d) => ' '.repeat(d.length)); // skip the destructuring line itself
    const hit = noDecl.match(use);
    if (hit) add('client-chat-history', 'High', 'The chat history comes from the browser and is sent to the model as-is: a user can forge earlier assistant or tool turns (a fake approval, a fake order lookup) or paste a huge history past the input cap. Load history on the server from a conversations table filtered by the session user (and tenant), accept only the new user message, cap its length, and let only the server write assistant and tool turns.', `${c.r}:${lineOf(src, hit.index)}`, hit[0]);
  }
}

// ------------------------------------------------------------------ tools with side effects
const aiProject = providersSeen.size > 0 || aiFilesCount > 0;
const SIDE_VERB = String.raw`(?:refund|delete|remove|cancel|send|transfer|pay|charge|withdraw|ban|update|book|issue)[_A-Z]\w+`;
const SIDE_TOOL = new RegExp(String.raw`\bname\s*:\s*['"` + '`' + String.raw`](${SIDE_VERB})['"` + '`' + String.raw`]|\b(${SIDE_VERB})\s*:\s*tool\s*\(`, 'g');
for (const { r, src } of aiProject ? code : []) {
  if (!/input_schema|inputSchema|\btool\s*\(/.test(src)) continue;
  if (/approv|confirm|draft|pending_?review|requires_?approval|needsApproval|human/i.test(src)) continue;
  for (const m of src.matchAll(SIDE_TOOL))
    add('side-effect-tool-no-approval', 'High', 'A tool that changes things (refund, cancel, send, delete…) is given to the model with no visible approval step: an injected document or a pushy user can make the model call it. Return a draft that a human approves, or enforce a strict server rule, and check ownership inside the tool.', `${r}:${lineOf(src, m.index)}`, m[1] ?? m[2]);
}

// ------------------------------------------------------------------ rendering model output
for (const { r, src } of aiProject ? code : []) {
  const aiish = /useChat|useCompletion|assistant|aiResponse|botMessage|message\.content|messages\.map|chatbot|llm|openai|anthropic|chat\.completions|generateText|streamText/i.test(src + r);
  if (!aiish) continue;
  const sanitized = /DOMPurify|sanitize|sanitizeHtml|xss\(|rehype-sanitize/i.test(src);
  for (const m of src.matchAll(/dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*([^}]*)\}|v-html\s*=\s*["']([^"']*)["']|\{@html\s+([^}]*)\}|\.innerHTML\s*=\s*([^;\n]*)/g)) {
    const expr = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim();
    if (sanitized && /sanitize|purify/i.test(expr)) continue;
    if (!sanitized || !/sanitize|purify/i.test(src.slice(Math.max(0, m.index - 400), m.index + 200)))
      add('model-output-as-html', 'Critical', 'Model output (or markdown converted from it) is rendered as raw HTML: injected instructions can make the model emit <img onerror> or links that run scripts or leak data. Render as text/safe markdown, or sanitize with an allowlist (DOMPurify).', `${r}:${lineOf(src, m.index)}`, expr.slice(0, 60));
  }
  const rr = src.search(/rehypeRaw|rehype-raw/);
  if (rr >= 0 && !/rehype-sanitize|rehypeSanitize/.test(src))
    add('markdown-raw-html', 'Critical', 'react-markdown with rehype-raw renders raw HTML from the model. Remove rehype-raw or add rehype-sanitize.', `${r}:${lineOf(src, rr)}`, 'rehype-raw');
}

// ------------------------------------------------------------------ vector search isolation
const TENANT = /tenant|user_?id|userId|owner|org_?id|orgId|organization|workspace|company_?id|companyId|account_?id|accountId|team_?id|teamId|auth\.uid\(\)|customer_?id|customerId|shop_?id|shopId|store_?id|storeId|project_?id|projectId/i;
const sqlFiles = files.filter((f) => /\.sql$/.test(f)).map((f) => ({ r: rel(f), src: read(f) }));
const allSql = sqlFiles.map((s) => s.src).join('\n');
const rlsTables = new Set([...allSql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:"?\w+"?\.)?"?(\w+)"?\s+enable\s+row\s+level\s+security/gi)].map((m) => m[1].toLowerCase()));
for (const { r, src } of sqlFiles) {
  for (const m of src.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:"?\w+"?\.)?"?(\w+)"?\s*\(([\s\S]*?)(\$\$|\$\w+\$)([\s\S]*?)\3([^;]*);/gi)) {
    const [, name, head, , body, tail] = m;
    if (!/<=>/.test(body) && !(/<#>|<->|<\+>/.test(body) && /embedding|vector/i.test(body))) continue; // <-> and <#> are also PostGIS operators
    const definer = /security\s+definer/i.test(head + tail);
    const filtered = TENANT.test(body);
    const tables = [...body.matchAll(/\bfrom\s+(?:"?\w+"?\.)?"?(\w+)"?/gi)].map((x) => x[1].toLowerCase());
    const where = `${r}:${lineOf(src, m.index)}`;
    if (definer && !filtered)
      add('vector-fn-definer-no-tenant', 'Critical', 'A vector search function is SECURITY DEFINER (bypasses RLS) and has no tenant/user filter: anyone who can call it searches every customer\'s documents. Make it SECURITY INVOKER with RLS, or add a tenant parameter set by the server, and revoke execute from public/anon.', where, name);
    else if (!definer && !filtered && tables.length && !tables.some((t) => rlsTables.has(t)))
      add('vector-fn-no-tenant-no-rls', 'High', 'A vector search function has no tenant/user filter and RLS is not enabled on its table in the migrations: results can include other customers\' documents. Enable RLS with a tenant policy or filter by tenant.', where, name);
  }
}
for (const { r, src } of code) {
  const admin = /SERVICE_ROLE|service_role|serviceRole|supabaseAdmin|createAdminClient|adminClient|getServiceClient/.test(src);
  for (const m of src.matchAll(/\.rpc\(\s*['"`](\w*(match|search|similar|nearest|semantic|retriev)\w*)['"`]\s*(,\s*)?/gi)) {
    const a = m[3] ? callArgs(src, src.indexOf('{', m.index + m[0].length - 1) >= 0 ? src.indexOf('{', m.index + m[0].length - 1) : m.index) : '';
    const where = `${r}:${lineOf(src, m.index)}`;
    const tenantArg = a.match(new RegExp(`(\\w*(${TENANT.source})\\w*)\\s*:\\s*([^,}\\n]+)`, 'i'));
    if (tenantArg && /\b(body|input|params|searchParams|req\.query|query|formData)\b/.test(tenantArg[0]) && !/session|user\.|auth|ctx\./i.test(tenantArg[0]))
      add('tenant-from-request', 'Critical', 'The tenant/user filter for retrieval comes from the request: a user can change it and read another customer\'s documents. Take the tenant from the server session or a trusted server-side mapping.', where, tenantArg[1]);
    else if (admin && !tenantArg)
      add('vector-search-service-role', 'Critical', 'Vector search through the service-role client (bypasses RLS) without a tenant/user argument: results can include every customer\'s documents. Use the user\'s session client with RLS, or pass a tenant id taken from the session.', where, m[1]);
  }
  if (admin) {
    // service-role query filtered by a tenant id that the browser sent (body / query string)
    const fromReq = new Set();
    for (const d of src.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:await\s+)?(?:req|request)\.json\(\)|(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:body|input|params|searchParams)\b/g))
      for (const v of (d[1] || d[2]).split(',')) { const n = v.split(':').pop().trim().split('=')[0].trim(); if (n && TENANT.test(n) && !/session|auth/i.test(n)) fromReq.add(n); }
    for (const m of src.matchAll(/\.eq\(\s*['"`](\w+)['"`]\s*,\s*([\w.]+)\s*\)/g)) {
      const v = m[2];
      if (!TENANT.test(m[1])) continue;
      if (fromReq.has(v) || /^(body|input|params|searchParams|req\.query)\./.test(v))
        add('tenant-from-request', 'Critical', 'A service-role query (bypasses RLS) is filtered by a tenant/company id the browser sent: a user can change it and read another customer\'s documents. Take the tenant from the server session (checked against memberships) or use the user\'s session client with RLS.', `${r}:${lineOf(src, m.index)}`, v);
    }
  }
  for (const m of src.matchAll(/`[^`]*(<=>|<#>|<->)[^`]*`/g)) {
    if (m[1] !== '<=>' && !/embedding|vector/i.test(m[0])) continue; // PostGIS distance, not vector search
    if (!TENANT.test(m[0]) && /select/i.test(m[0]))
      add('raw-vector-sql-no-tenant', 'High', 'Raw SQL vector search without a tenant/user condition: unless RLS applies to this connection (usually not with a server DB user), results include all customers\' documents. Add WHERE tenant_id = <from session>.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  for (const m of src.matchAll(/\.query\(\s*\{/g)) {
    if (!/pinecone|index\(|namespace/i.test(src)) break;
    const a = callArgs(src, m.index + m[0].length - 1);
    if (/vector|topK/.test(a) && !/filter|namespace/.test(a) && !/\.namespace\(/.test(src))
      add('vector-db-no-filter', 'High', 'Vector DB query without a metadata filter or namespace per tenant: results can mix customers\' documents. Filter by tenant (or one namespace per tenant) using the tenant from the session.', `${r}:${lineOf(src, m.index)}`, 'query({ … })');
  }
}

// ------------------------------------------------------------------ env files: AI keys with a public prefix
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?(\w+)\s*=/);
    if (m && PUBLIC_PREFIX.test(m[1]) && AI_VAR.test(m[1].replace(PUBLIC_PREFIX, '')) && /KEY|TOKEN|SECRET/.test(m[1]))
      add('ai-key-public-env', 'Critical', 'An AI provider key has a public prefix: it is bundled into the browser or app for anyone to read. Rename it without the prefix, use it only on the server, and rotate it if it was deployed.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// model id literals repeated across files (not judged by name; just centralize them)
const repeated = [...modelLiterals.entries()].filter(([, s]) => new Set([...s].map((w) => w.split(':')[0])).size >= 2);
for (const [lit, s] of repeated)
  add('model-id-scattered', 'Low', 'The same model ID is hardcoded in several files: changing model (cheaper, newer, after an eval) means hunting literals. Read model IDs from one config/env.', [...s][0], `${lit} (${new Set([...s].map((w) => w.split(':')[0])).size} files)`);

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
console.log('ai-check (read-only) — ' + root);
console.log(`Detected: AI libs: ${[...providersSeen].join(', ') || 'none in package.json'} | files calling a model: ${aiFilesCount} | SQL files: ${sqlFiles.length} | source files: ${code.length}${spa ? ' | client-side app (SPA/mobile)' : ''}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: a usage limit/alert is set in the AI provider dashboard, keys used in production are not the ones that leaked, RLS policies applied in the database match the migrations, tools with side effects need human approval, and an eval set is run before prompt/model changes.');
process.exitCode = 0;
