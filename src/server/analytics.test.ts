import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scrubEvent, withoutQuery } from '~/lib/analytics-privacy'
import { analyticsSetup, handleAnalytics } from './analytics.server'

// Analytics: when the browser is told to use PostHog, and what may leave it.
describe('analytics', () => {
  it('is on only with a PostHog project key, and can be left out', () => {
    assert.equal(analyticsSetup({}), null)
    assert.deepEqual(analyticsSetup({ POSTHOG_KEY: ' phc_abc ' }), { token: 'phc_abc', host: 'https://us.i.posthog.com' })
    assert.deepEqual(analyticsSetup({ POSTHOG_KEY: 'phc_abc', POSTHOG_HOST: 'https://eu.i.posthog.com/' }), { token: 'phc_abc', host: 'https://eu.i.posthog.com' })
    assert.equal(analyticsSetup({ POSTHOG_KEY: 'phc_abc', ORORA_ANALYTICS: 'off' }), null)
    assert.equal(analyticsSetup({ POSTHOG_KEY: 'phc_abc', POSTHOG_HOST: 'not a url' }), null)
    assert.equal(analyticsSetup({ POSTHOG_KEY: 'phc_abc', POSTHOG_HOST: 'javascript:alert(1)' }), null)
  })

  it('tells the browser where to send events, without caching', async () => {
    const before = { key: process.env.POSTHOG_KEY, host: process.env.POSTHOG_HOST }
    try {
      process.env.POSTHOG_KEY = 'phc_test'
      delete process.env.POSTHOG_HOST
      const on = handleAnalytics(new Request('http://localhost/api/analytics', { headers: { 'cf-connecting-ip': '192.0.2.40' } }))
      assert.equal(on.headers.get('cache-control'), 'no-store')
      assert.deepEqual(await on.json(), { analytics: { token: 'phc_test', host: 'https://us.i.posthog.com' } })
      delete process.env.POSTHOG_KEY
      const off = handleAnalytics(new Request('http://localhost/api/analytics', { headers: { 'cf-connecting-ip': '192.0.2.41' } }))
      assert.deepEqual(await off.json(), { analytics: null })
    } finally {
      if (before.key === undefined) delete process.env.POSTHOG_KEY
      else process.env.POSTHOG_KEY = before.key
      if (before.host !== undefined) process.env.POSTHOG_HOST = before.host
    }
  })

  it('strips everything after the path from every address an event carries', () => {
    assert.equal(withoutQuery('https://orora.test/dashboard/transactions?q=pharmacy&page=2#top'), 'https://orora.test/dashboard/transactions')
    assert.equal(withoutQuery('not a url'), '')
    const event = scrubEvent({
      properties: {
        $current_url: 'https://orora.test/dashboard/transactions?q=clinic',
        $referrer: 'https://mail.example.test/inbox?token=secret',
        $pathname: '/dashboard/transactions',
        operation: 'created',
        count: 3,
      },
      $set_once: { $initial_current_url: 'https://orora.test/?ref=x', $initial_referrer: '$direct' },
    })
    assert.deepEqual(event, {
      properties: {
        $current_url: 'https://orora.test/dashboard/transactions',
        $referrer: 'https://mail.example.test/inbox',
        $pathname: '/dashboard/transactions',
        operation: 'created',
        count: 3,
      },
      $set_once: { $initial_current_url: 'https://orora.test/', $initial_referrer: '$direct' },
    })
    assert.equal(scrubEvent(null), null)
  })
})
