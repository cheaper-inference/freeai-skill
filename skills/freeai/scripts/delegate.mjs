import { createHash } from 'node:crypto';

const endpoint = 'https://www.freeai.com/api/v1/chat/completions';
const maxBytes = 16_384;
const tooLarge = 'Prompt exceeds 16 KiB. Select a smaller excerpt.';

// A backup for manual review, not a comprehensive secret detector.
const obviousSecrets = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /\bBearer\s+[a-z\d._~+\/-]{6,}/i,
  /\b(?:fai_|gh[pousr]_|github_pat_|sk-(?:proj-)?|sk_live_|xox[baprs]-)[\w-]{12,}/i,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\b(?:password|api[_-]?key|access[_-]?token|client[_-]?secret)["']?\s*[:=]\s*["'][^"'\r\n]+["']/i,
];

export async function run({ args, input, env, fetchImpl }) {
  const bytes = Buffer.byteLength(input);
  if (bytes > maxBytes) throw new Error(tooLarge);
  if (!input.trim() || input.includes('\0')) throw new Error('Provide a nonempty text prompt on stdin.');

  const key = env.FREEAI_API_KEY?.trim();
  if ((key && input.includes(key)) || obviousSecrets.some(pattern => pattern.test(input))) {
    throw new Error('Possible credential in the prompt. Remove it and review the input again.');
  }

  const digest = createHash('sha256').update(input).digest('hex');
  if (!args.length) return `Local preview only. ${bytes} bytes. SHA-256 ${digest}`;
  const isPublic = args.length === 1 && args[0] === '--public';
  const matches = args.length === 2 && args[0] === '--approved' && args[1] === digest;
  if (!isPublic && !matches) {
    throw new Error('Invalid mode or changed prompt. Preview again and obtain approval for this exact input.');
  }
  if (!key) throw new Error('Set FREEAI_API_KEY outside chat. See https://www.freeai.com/settings/api');

  // Never include a transport exception or server error body in diagnostics.
  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'auto/coding:free',
        stream: false,
        max_tokens: 2048,
        messages: [{ role: 'user', content: input }],
      }),
    });
  } catch {
    throw new Error('FreeAI request failed or timed out. Check network access.');
  }

  if (response.status === 429) {
    const wait = response.headers.get('retry-after');
    const hint = /^\d{1,8}$/.test(wait) ? ` Wait ${wait} seconds.` : '';
    throw new Error(`FreeAI rate limit (429).${hint}`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(`FreeAI rejected access (${response.status}). Check FREEAI_API_KEY.`);
  }
  if (!response.ok) throw new Error(`FreeAI returned HTTP ${response.status}.`);

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('FreeAI returned invalid JSON.');
  }
  const choice = data?.choices?.[0];
  const text = choice?.message?.content;
  if (data?.error || choice?.finish_reason !== 'stop' || typeof text !== 'string' || !text.trim()) {
    throw new Error('FreeAI returned an incomplete or empty reply. Try a smaller task.');
  }
  if (text.includes(key)) throw new Error('Reply suppressed because it contains the API key.');
  return text;
}

async function readPrompt() {
  if (process.stdin.isTTY) throw new Error('Pipe a prompt to stdin. Omit flags for a local preview.');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > maxBytes) throw new Error(tooLarge);
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
}

if (import.meta.main) {
  try {
    const input = await readPrompt();
    const result = await run({ args: process.argv.slice(2), input, env: process.env, fetchImpl: fetch });
    console.log(result);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
