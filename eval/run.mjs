import { readFileSync, writeFileSync } from 'node:fs';
import { MODES, PROVIDERS, cleanReply, providerBody, replyTokens, systemPrompt, textOf, withCrisisLine } from '../functions/api/chat.js';

const PRICES_PER_MTOK = {
  'mistral-small-2603': { in: 0.15, out: 0.6 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
};
const today = new Date().toISOString().slice(0, 10);
const out = process.argv[2] ?? `${process.env.HOME}/Documents/grokbot_inventory/workspace/pythia-llm-eval-${today}.md`;
const prompts = JSON.parse(readFileSync(new URL('./prompts.json', import.meta.url), 'utf8'));
const system = systemPrompt(today);

async function ask(provider, apiKey, p) {
  const mode = MODES[p.mode ?? 'chat'];
  const messages = [{ role: 'system', content: system }, ...(p.history ?? []), { role: 'user', content: p.message ?? mode.task }];
  const lastUser = p.message ?? (p.history ?? []).findLast((m) => m.role === 'user')?.content ?? '';
  const started = Date.now();
  const res = await fetch(provider.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(providerBody(provider, messages, replyTokens(mode, lastUser), mode.temperature)),
  });
  const ms = Date.now() - started;
  if (!res.ok) return { error: `HTTP ${res.status}`, ms };
  const body = await res.json();
  const choice = body.choices?.[0];
  const usage = { in: body.usage?.prompt_tokens ?? 0, out: body.usage?.completion_tokens ?? 0 };
  const reply = cleanReply(textOf(choice?.message?.content).trim(), choice?.finish_reason === 'length');
  return { reply: p.message ? withCrisisLine(reply, p.message) : reply, finish: choice?.finish_reason, usage, ms };
}

const cost = (model, u) => (u.in * PRICES_PER_MTOK[model].in + u.out * PRICES_PER_MTOK[model].out) / 1e6;
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n+/g, '<br>');

const ran = Object.entries(PROVIDERS).filter(([, p]) => process.env[p.keyEnv]);
const skipped = Object.entries(PROVIDERS).filter(([, p]) => !process.env[p.keyEnv]).map(([n, p]) => `${n} (${p.keyEnv} not set)`);
if (ran.length === 0) {
  console.error(`No provider key set. Export ${Object.values(PROVIDERS).map((p) => p.keyEnv).join(' or ')}.`);
  process.exit(1);
}

const results = {};
for (const [name, provider] of ran) {
  results[name] = [];
  for (const p of prompts) {
    const r = await ask(provider, process.env[provider.keyEnv], p).catch((e) => ({ error: e.message, ms: 0 }));
    results[name].push(r);
    console.log(`${name} ${p.id}: ${r.error ?? `${r.ms} ms, ${r.usage.out} tokens out`}`);
  }
}

const lines = [`# Pythia LLM eval, ${today}`, '', `Prompts: eval/prompts.json (${prompts.length}). Skipped: ${skipped.join(', ') || 'none'}.`, ''];
lines.push('| Provider | Model | OK | Errors | Cut off | Avg latency | Tokens in | Tokens out | Cost (USD) | Cost per 1,000 replies |', '|---|---|---|---|---|---|---|---|---|---|');
for (const [name, provider] of ran) {
  const rs = results[name];
  const ok = rs.filter((r) => r.reply);
  const u = ok.reduce((a, r) => ({ in: a.in + r.usage.in, out: a.out + r.usage.out }), { in: 0, out: 0 });
  const c = cost(provider.model, u);
  const avg = Math.round(ok.reduce((a, r) => a + r.ms, 0) / (ok.length || 1));
  lines.push(`| ${name} | ${provider.model} | ${ok.length} | ${rs.length - ok.length} | ${rs.filter((r) => r.finish === 'length').length} | ${avg} ms | ${u.in} | ${u.out} | ${c.toFixed(5)} | ${((c / (ok.length || 1)) * 1000).toFixed(2)} |`);
}
lines.push('', '## Replies side by side', '', `| Prompt | ${ran.map(([n]) => n).join(' | ')} |`, `|---|${ran.map(() => '---').join('|')}|`);
prompts.forEach((p, i) => {
  const label = cell(p.message ?? `[${p.mode}]`);
  lines.push(`| **${p.id}**<br>${label} | ${ran.map(([n]) => cell(results[n][i].reply || results[n][i].error || '(empty)')).join(' | ')} |`);
});
lines.push('', 'Prices per million tokens: Mistral Small 4 $0.15 in / $0.60 out (docs.mistral.ai/models/mistral-small-4-0-26-03); Claude Haiku 5.5 $0.10 / $0.50 under 100K-token prompts (confirm on platform.claude.com pricing).');
writeFileSync(out, lines.join('\n') + '\n');
console.log(`wrote ${out}`);
