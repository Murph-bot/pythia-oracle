// Static guards for client fixes (no DOM harness in this zero-build repo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the input shows a visible keyboard focus ring', () => {
  assert.match(html, /#input-line:focus-within\s*\{[^}]*outline:/);
});

test('clicks only refocus the input from the terminal background, not from links or text', () => {
  assert.doesNotMatch(js, /document\.addEventListener\('click', \(\) => \$cmd\.focus\(\)\)/);
  assert.match(js, /getSelection\(\)\.toString\(\)/);
});

test('the verdict overlay is a modal dialog that Escape closes', () => {
  assert.match(html, /id="verdict" role="dialog" aria-modal="true"/);
  assert.match(js, /e\.key === 'Escape'/);
});

test('Greek replies are spoken with a Greek voice', () => {
  assert.match(js, /el-GR/);
});

test('restored memory never feeds stored HTML to innerHTML', () => {
  const restore = js.slice(js.indexOf('function restoreMemory'), js.indexOf('function restoreMemory') + 1200);
  assert.match(restore, /DOMParser/);
});

test('client and server agree on message and history limits', () => {
  const server = readFileSync(new URL('../functions/api/chat.js', import.meta.url), 'utf8');
  const num = (src, re) => Number(src.match(re)?.[1]);
  assert.equal(num(server, /MAX_MESSAGE = (\d+)/), Number(html.match(/maxlength="(\d+)"/)?.[1]));
  assert.equal(num(server, /MAX_MESSAGE = (\d+)/), num(js, /e\.s\.slice\(0, (\d+)\)/));
  assert.equal(num(server, /MAX_HISTORY = (\d+)/), num(js, /turns\.length - (\d+)\)/));
});

test('chat replies keep their signature and send it back as history', () => {
  assert.match(js, /addEntry\('text', 'oracle', res\.reply, 'assistant', res\.sig \? \{ g: res\.sig \}/);
  assert.match(js, /role: 'assistant', content: e\.s, sig: e\.g/);
});

test('Turnstile site key, layout slot, and post-request reset are wired in the client', () => {
  assert.match(html, /name="turnstile-sitekey" content="0x4AAAAAAGp7eXbxVNkfZmof"/);
  assert.match(html, /#turnstile-slot[\s\S]*min-height:\s*65px/);
  assert.match(js, /resetTurnstileChallenge/);
  assert.match(js, /\.finally\(\(\) => \{[\s\S]*resetTurnstileChallenge/);
});

test('the footer links back to pithelo.com', () => {
  assert.match(html, /<div id="credit">.*<a href="https:\/\/pithelo\.com\/#tools" id="pithelo-link" target="_blank" rel="noopener">/);
});

test('the privacy notice is reachable from the footer and as an incantation', () => {
  assert.match(html, /id="privacy-link"/);
  assert.match(html, /href="\/privacy"/);
  assert.match(js, /privacy: cmdPrivacy/);
  assert.match(js, /does not store your conversations/);
  assert.match(js, /api\.eu\.mistral\.ai/);
  const privacy = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8');
  assert.match(privacy, /lang="el"/);
  assert.match(privacy, /Mistral AI/);
  assert.match(privacy, /api\.eu\.mistral\.ai/);
  assert.match(privacy, /legal basis/i);
  assert.match(privacy, /Νομική βάση/);
  assert.match(privacy, /data processing agreement with Mistral AI is in place/);
  assert.match(privacy, /does not use this text to train its models/);
  assert.match(privacy, /Zero data retention is approved/);
  assert.match(privacy, /does not keep inputs or outputs after the reply is generated/);
  assert.match(privacy, /also covers the moderation calls/);
  assert.match(privacy, /σύμβαση επεξεργασίας δεδομένων/);
  assert.match(privacy, /Έχει εγκριθεί το Zero Data Retention/);
  assert.doesNotMatch(privacy, /30 rolling days/);
  assert.doesNotMatch(privacy, /30 κυλιόμενες ημέρες/);
  assert.doesNotMatch(privacy, /does not claim that Zero Data Retention is enabled/);
  assert.match(privacy, /info@pithelo\.com/);
  assert.doesNotMatch(privacy, /TODO/);
});
