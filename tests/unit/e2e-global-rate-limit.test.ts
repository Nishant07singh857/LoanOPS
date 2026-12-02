// E2E global rate-limit flag — pins the exact contract of
// E2E_RELAX_GLOBAL_RATE_LIMIT (src/lib/server/rate-limit.ts):
//
// - The Playwright suite drives the whole app from a single client
//   identity (specs vary x-forwarded-for only on login calls), so its
//   ordinary data calls share ONE api_global bucket and the suite was
//   rate-limiting ITSELF at 300 req/min, failing random late-run tests
//   with 429s unrelated to the change under test.
// - playwright.config.ts sets the flag in webServer.env for the test
//   server only. These tests prove the blast radius is exactly one scope:
//     flag ON  → api_global never blocks; auth_login still blocks at 8;
//                enquiry_submit still blocks at 5.
//     flag OFF → api_global blocks at 300 (production behaviour, unchanged).
//     flag set to anything other than 'true' → still blocks at 300.
// - The limiter is exercised on its in-memory path (Redis forced off),
//   the same fallback CI runs with no Upstash env configured.

import assert from 'node:assert/strict'
import { setRedisClientForTests } from '../../src/lib/server/redis'
import { checkRateLimit, RATE_LIMIT_POLICIES, type RateLimitResult } from '../../src/lib/server/rate-limit'

interface TestCase {
  name: string
  fn: () => void | Promise<void>
}

const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>) {
  tests.push({ name, fn })
}

const FLAG = 'E2E_RELAX_GLOBAL_RATE_LIMIT'
const GLOBAL_LIMIT = RATE_LIMIT_POLICIES.api_global.maxRequests // 300
const LOGIN_LIMIT = RATE_LIMIT_POLICIES.auth_login.maxRequests // 8
const ENQUIRY_LIMIT = RATE_LIMIT_POLICIES.enquiry_submit.maxRequests // 5

async function callTimes(scope: 'api_global' | 'auth_login' | 'enquiry_submit', key: string, n: number) {
  const results: RateLimitResult[] = []
  for (let i = 0; i < n; i++) {
    results.push(await checkRateLimit(scope, [key]))
  }
  return results
}

// ============================================================
// Flag ON — only api_global is relaxed
// ============================================================

test('flag ON: api_global allows well beyond 300 requests in the window', async () => {
  process.env[FLAG] = 'true'
  const results = await callTimes('api_global', 'e2e flag on global bucket', GLOBAL_LIMIT + 50)
  assert.ok(results.every((r) => r.ok), 'every api_global call must be allowed with the flag on')
  assert.ok(results.every((r) => r.limit === GLOBAL_LIMIT))
})

test('flag ON: auth_login still blocks at 8', async () => {
  process.env[FLAG] = 'true'
  const results = await callTimes('auth_login', 'e2e flag on login bucket', LOGIN_LIMIT + 1)
  assert.deepEqual(
    results.map((r) => r.ok),
    [...Array(LOGIN_LIMIT).fill(true), false]
  )
  assert.equal(results[LOGIN_LIMIT].limit, LOGIN_LIMIT)
})

test('flag ON: enquiry_submit still blocks at 5', async () => {
  process.env[FLAG] = 'true'
  const results = await callTimes('enquiry_submit', 'e2e flag on enquiry bucket', ENQUIRY_LIMIT + 1)
  assert.deepEqual(
    results.map((r) => r.ok),
    [...Array(ENQUIRY_LIMIT).fill(true), false]
  )
  assert.equal(results[ENQUIRY_LIMIT].limit, ENQUIRY_LIMIT)
})

// ============================================================
// Flag OFF / not exactly 'true' — production behaviour, unchanged
// ============================================================

test('flag OFF: api_global blocks at 300', async () => {
  delete process.env[FLAG]
  const results = await callTimes('api_global', 'e2e flag off global bucket', GLOBAL_LIMIT + 1)
  assert.deepEqual(
    results.map((r) => r.ok),
    [...Array(GLOBAL_LIMIT).fill(true), false]
  )
  const blocked = results[GLOBAL_LIMIT]
  assert.equal(blocked.limit, GLOBAL_LIMIT)
  assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60)
})

test("flag set to a non-'true' value: api_global still blocks at 300", async () => {
  process.env[FLAG] = '1'
  const results = await callTimes('api_global', 'e2e flag nontrue global bucket', GLOBAL_LIMIT + 1)
  assert.deepEqual(
    results.map((r) => r.ok),
    [...Array(GLOBAL_LIMIT).fill(true), false]
  )
})

// ============================================================
// RUNNER
// ============================================================

async function runTests() {
  // Force the in-memory limiter path (no Redis in CI's unit step either)
  // and snapshot the env we are about to mutate so it can be restored.
  const savedFlag = process.env[FLAG]
  const savedUrl = process.env.UPSTASH_REDIS_REST_URL
  const savedToken = process.env.UPSTASH_REDIS_REST_TOKEN
  const savedKvUrl = process.env.KV_REST_API_URL
  const savedKvToken = process.env.KV_REST_API_TOKEN
  delete process.env.UPSTASH_REDIS_REST_URL
  delete process.env.UPSTASH_REDIS_REST_TOKEN
  delete process.env.KV_REST_API_URL
  delete process.env.KV_REST_API_TOKEN
  setRedisClientForTests(null)

  console.log(`\nRunning ${tests.length} e2e-global-rate-limit unit tests...\n`)
  let passed = 0
  try {
    for (const t of tests) {
      delete process.env[FLAG]
      try {
        await t.fn()
        console.log(`✓ ${t.name}`)
        passed++
      } catch (err) {
        console.error(`✗ ${t.name}`)
        console.error(err)
        process.exit(1)
      }
    }
  } finally {
    if (savedFlag === undefined) delete process.env[FLAG]
    else process.env[FLAG] = savedFlag
    if (savedUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
    else process.env.UPSTASH_REDIS_REST_URL = savedUrl
    if (savedToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
    else process.env.UPSTASH_REDIS_REST_TOKEN = savedToken
    if (savedKvUrl === undefined) delete process.env.KV_REST_API_URL
    else process.env.KV_REST_API_URL = savedKvUrl
    if (savedKvToken === undefined) delete process.env.KV_REST_API_TOKEN
    else process.env.KV_REST_API_TOKEN = savedKvToken
    setRedisClientForTests(undefined)
  }
  console.log(`\nAll ${passed}/${tests.length} e2e-global-rate-limit unit tests passed.`)
}
runTests()
