import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { run } from '../skills/freeai/scripts/delegate.mjs'

const input = 'Draft tests for clamp(x, min, max).\n'
const digest = createHash('sha256').update(input).digest('hex')
const key = 'fai_' + 'test'.repeat(10)
const env = { FREEAI_API_KEY: key, OPENAI_API_KEY: 'other-provider' }
const reply = (content, reason = 'stop') =>
  Response.json({ choices: [{ message: { content }, finish_reason: reason }] })

function invoke(fetchImpl, options = {}) {
  return run({ args: ['--public'], input, env, ...options, fetchImpl })
}

test('preview is local, needs no key and identifies the exact input without echoing it', async t => {
  const fetch = t.mock.fn()
  const preview = await invoke(fetch, { args: [], env: {} })
  assert.equal(fetch.mock.callCount(), 0)
  assert.ok(preview.includes(digest))
  assert.ok(!preview.includes('clamp'))
})

test('invalid scope, changed private prompts and missing credentials fail before sending', async t => {
  const fetch = t.mock.fn()
  for (const options of [
    { args: ['--approved'] },
    { args: ['--approved', digest], input: input.trimEnd() },
    { args: ['--public', '--approved', digest] },
    { args: ['--send'] },
    { env: { OPENAI_API_KEY: 'other-provider' } },
  ]) {
    await assert.rejects(invoke(fetch, options))
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('rejects blank, oversized and secret-bearing inputs before sending', async t => {
  const fetch = t.mock.fn()
  for (const text of [
    '  \n', 'é'.repeat(8193), 'example ' + key,
    '-----BEGIN PRIVATE KEY-----\nexample\n-----END PRIVATE KEY-----',
    'ghp_' + 'a'.repeat(36),
    'Authorization: Bearer ' + 'b'.repeat(40),
  ]) {
    await assert.rejects(invoke(fetch, { input: text }), error => !error.message.includes(text))
  }
  assert.equal(fetch.mock.callCount(), 0)
})

for (const args of [['--public'], ['--approved', digest]]) {
  test(args[0] + ' sends one request to the free model with only the FreeAI key', async t => {
    const fetch = t.mock.fn(async () => reply('test draft'))
    assert.equal(await invoke(fetch, { args }), 'test draft')
    assert.equal(fetch.mock.callCount(), 1)
    const [url, options] = fetch.mock.calls[0].arguments
    assert.equal(String(url), 'https://www.freeai.com/api/v1/chat/completions')
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    const headers = new Headers(options.headers)
    assert.equal(headers.get('authorization'), 'Bearer ' + key)
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'auto/coding:free')
    assert.equal(body.stream, false)
    assert.deepEqual(body.messages.at(-1), { role: 'user', content: input })
    assert.ok(!options.body.includes(key))
    assert.ok(!JSON.stringify([[...headers], body]).includes(env.OPENAI_API_KEY))
  })
}

test('rate limits surface the wait time without an automatic retry', async t => {
  const fetch = t.mock.fn(async () => new Response(null, {
    status: 429, headers: { 'Retry-After': '37' },
  }))
  await assert.rejects(invoke(fetch), /\b37(?!\d)/)
  assert.equal(fetch.mock.callCount(), 1)
})

test('failed or incomplete responses never leak raw errors or partial output', async () => {
  const detail = 'sensitive response'
  for (const fetch of [
    async () => { throw new Error(detail + key) },
    async () => new Response(detail, { status: 401 }),
    async () => new Response(detail),
    async () => Response.json({ error: { message: detail } }),
    async () => reply('   '),
    async () => reply(detail, 'length'),
    async () => reply(detail, 'tool_calls'),
  ]) {
    await assert.rejects(invoke(fetch), error =>
      error instanceof Error && !error.message.includes(detail) && !error.message.includes(key))
  }
})
