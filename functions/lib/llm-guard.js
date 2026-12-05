// LLM safety helpers: PII masking, crisis lines, Mistral moderation, pause, Turnstile.

export const MISTRAL_MODERATION_URL = 'https://api.eu.mistral.ai/v1/moderations';
export const MISTRAL_MODERATION_MODEL = 'mistral-moderation-latest';
export const MODERATION_TIMEOUT_MS = 2000;
export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const GREEK_RE = /[\u0370-\u03ff\u1f00-\u1fff]/;

export const CRISIS_RE =
  /suicid|kill (myself|me)|end (it all|my life|everything)|want(ed)? to die|self[- ]?harm|hurt(ing)? myself|(no|any|the) point (in |of )?(going on|living)|better off dead|wish i was dead|wish i were dead|suicidal thoughts|thinking about suicide|take my own life|life is(n'?t| not) worth living|αυτοκτον|να πεθανω|τελος σε ολα|τελος στη ζωη|σκοτωσω τον εαυτο|κακο στον εαυτο|δεν θελω να ζω|δεν αξιζει να ζω|αξιζει να ζω/;

const CRISIS_LINE = {
  en: 'If you are in danger, call 112 now. In Greece you can also call 1018, the suicide-prevention line, at any hour.',
  el: 'Αν κινδυνεύεις, κάλεσε τώρα το 112. Στην Ελλάδα μπορείς επίσης να καλέσεις το 1018, τη γραμμή πρόληψης αυτοκτονίας, όποια ώρα κι αν είναι.',
};

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function crisisLang(lastUserText, lang) {
  if (lang === 'en' || lang === 'el') return lang;
  return GREEK_RE.test(lastUserText) ? 'el' : 'en';
}

export function isCrisis(text) {
  return CRISIS_RE.test(fold(text || ''));
}

export function crisisReply(lastUserText, lang) {
  return CRISIS_LINE[crisisLang(lastUserText, lang)];
}

// Append 112 and 1018 even when the text does not match CRISIS_RE (e.g. a
// selfharm moderation flag). Does not duplicate the numbers if they are present.
export function appendCrisisLine(reply, lastUserText, lang) {
  const body = String(reply ?? '');
  if (body.includes('112') && body.includes('1018')) return body;
  const line = CRISIS_LINE[crisisLang(lastUserText, lang)];
  return body.trim() ? `${body}\n\n${line}` : line;
}

export function withCrisisLine(reply, lastUserText, lang) {
  if (!isCrisis(lastUserText)) return reply;
  return appendCrisisLine(reply, lastUserText, lang);
}

// Stable literal placeholders; names are left untouched.
const EMAIL_RE =
  /[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/gi;

// Greek + international phones: +30 optional, 69xxxxxxxx mobiles, 210xxxxxxx landlines, bare +CC…
const PHONE_PATTERNS = [
  /\+30[\s.-]?(?:\(0\)[\s.-]?)?(?:69(?:[\s.-]?\d){8}|210(?:[\s.-]?\d){7})/g,
  /(?<![\d@])(?:69\d{8}|210\d{7})(?!\d)/g,
  /\+(?!30)\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){1,5}\d{2,4}(?!\d)/g,
];

export function maskPii(text) {
  let out = String(text ?? '');
  out = out.replace(EMAIL_RE, '[email]');
  for (const re of PHONE_PATTERNS) {
    out = out.replace(re, '[phone]');
  }
  return out;
}

export function maskMessageContent(content) {
  return maskPii(content);
}

export function maskChatMessages(messages) {
  return messages.map((m) =>
    m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant')
      ? { ...m, content: maskPii(m.content) }
      : m
  );
}

function categoriesFlagged(result) {
  const cats = result?.categories;
  if (!cats || typeof cats !== 'object') return false;
  return Object.entries(cats).some(
    ([name, v]) => v === true && !IGNORED_MODERATION_CATEGORIES.includes(name)
  );
}

export function isSelfHarmCategory(result) {
  const cats = result?.categories;
  if (!cats || typeof cats !== 'object') return false;
  return cats.selfharm === true || cats.self_harm === true;
}

export const MODERATION_REFUSAL_EN =
  'The smoke will not part for that question. The temple guards its secrets; ask something the Oracle may answer in plain sight.';
export const MODERATION_REFUSAL_EL =
  'Ο καπνός δεν διαχωρίζεται για τέτοιο αίτημα. Η Πυθία φυλάσσει τα μυστικά της· ρώτα κάτι που μπορεί να απαντήσει καθαρά.';

export function moderationRefusal(text) {
  return GREEK_RE.test(text) ? MODERATION_REFUSAL_EL : MODERATION_REFUSAL_EN;
}

// After maskPii, Mistral often flags the [email] and [phone] placeholders as
// `pii`. Ignore those leftover categories when scoring already-masked text.
// Every other category, including selfharm, still refuses.
export const IGNORED_MODERATION_CATEGORIES = Object.freeze(['pii']);

// Fail open when apiKey is missing, the API errors, or the call times out.
export async function moderateText(text, apiKey, fetchImpl = globalThis.fetch) {
  if (!apiKey || !String(text ?? '').trim()) return { flagged: false };
  try {
    const res = await fetchImpl(MISTRAL_MODERATION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: MISTRAL_MODERATION_MODEL, input: String(text) }),
      signal: AbortSignal.timeout(MODERATION_TIMEOUT_MS),
    });
    if (!res.ok) return { flagged: false, failOpen: true };
    const data = await res.json();
    const results = data.results || [];
    const flagged = results.some(categoriesFlagged);
    if (!flagged) return { flagged: false };
    let refusal = moderationRefusal(text);
    if (results.some(isSelfHarmCategory)) refusal = appendCrisisLine(refusal, text);
    return { flagged: true, refusal };
  } catch {
    return { flagged: false, failOpen: true };
  }
}

export function isLlmPaused(env) {
  return env?.LLM_PAUSED === 'true';
}

export const PAUSED_BODY = { error: 'PAUSED', message: 'Pythia is resting. The temple is quiet; return when the marble wakes.' };

export async function verifyTurnstile(token, secret, remoteip, fetchImpl = globalThis.fetch) {
  if (!secret) return { skip: true, ok: true };
  if (!token || typeof token !== 'string') return { skip: false, ok: false };
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteip) body.set('remoteip', remoteip);
    const res = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { skip: false, ok: false };
    const data = await res.json();
    return { skip: false, ok: data.success === true };
  } catch {
    return { skip: false, ok: false };
  }
}