import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterWelcome, needsWelcome, periodShowing, setupOf, stepLine, welcomeStep } from './onboarding'

describe('welcome steps', () => {
  it('start with the recovery code, shown when it’s here and renewed when it isn’t', () => {
    assert.equal(welcomeStep({ recoverySaved: false, started: false }, true), 'recovery-show')
    assert.equal(welcomeStep({ recoverySaved: false, started: false }, false), 'recovery-renew')
  })

  it('ask how to start once the code is kept, and wherever it was kept', () => {
    assert.equal(welcomeStep({ recoverySaved: true, started: false }, false), 'start')
    assert.equal(welcomeStep({ recoverySaved: true, started: false }, true), 'start')
  })

  it('are done once started, even when a newer code still waits to be confirmed (the dashboard asks for that)', () => {
    assert.equal(welcomeStep({ recoverySaved: true, started: true }, false), 'done')
    assert.equal(welcomeStep({ recoverySaved: false, started: true }, true), 'done')
    assert.equal(welcomeStep(undefined, true), 'done', 'an older server that doesn’t say')
  })

  it('say where the person is in words', () => {
    assert.equal(stepLine('recovery-show'), 'Step 1 of 2')
    assert.equal(stepLine('recovery-renew'), 'Step 1 of 2')
    assert.equal(stepLine('start'), 'Step 2 of 2')
    assert.equal(stepLine('done'), null)
  })
})

describe('who gets the welcome', () => {
  it('is a new account that hasn’t started, never the demo or an account the server says nothing about', () => {
    assert.equal(needsWelcome({ setup: { recoverySaved: false, started: false } }), true)
    assert.equal(needsWelcome({ setup: { recoverySaved: true, started: false } }), true)
    assert.equal(needsWelcome({ setup: { recoverySaved: false, started: true } }), false)
    assert.equal(needsWelcome({}), false)
    assert.equal(needsWelcome({ demo: true, setup: { recoverySaved: false, started: false } }), false)
    assert.deepEqual(setupOf({ demo: true }), { recoverySaved: true, started: true })
  })
})

describe('after the welcome', () => {
  it('goes on to the page the person was heading to, inside the app only', () => {
    assert.equal(afterWelcome(undefined), '/dashboard')
    assert.equal(afterWelcome('/dashboard/budgets?period=last-month'), '/dashboard/budgets?period=last-month')
    assert.equal(afterWelcome('/dashboard?period=this-month'), '/dashboard?period=this-month')
    assert.equal(afterWelcome('/dashboard/welcome?next=/dashboard'), '/dashboard', 'never back to the welcome')
    assert.equal(afterWelcome('/dashboardish'), '/dashboard')
    assert.equal(afterWelcome('//evil.example/dashboard'), '/dashboard')
    assert.equal(afterWelcome('https://evil.example/dashboard'), '/dashboard')
    assert.equal(afterWelcome('/'), '/dashboard')
  })
})

describe('after a statement', () => {
  it('opens on the period its last day falls in, so the new rows are on screen', () => {
    const today = '2026-11-30'
    assert.equal(periodShowing('2026-11-12', today), 'this-month')
    assert.equal(periodShowing('2026-10-31', today), 'last-month')
    assert.equal(periodShowing('2026-10-01', today), 'last-month')
    assert.equal(periodShowing('2026-09-30', today), '3m')
    assert.equal(periodShowing('2026-09-01', today), '3m')
    assert.equal(periodShowing('2026-08-31', today), '6m')
    assert.equal(periodShowing('2026-06-01', today), '6m')
    assert.equal(periodShowing('2026-05-31', today), '12m')
    assert.equal(periodShowing('2026-01-15', today), '12m')
  })
})
