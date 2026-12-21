import test from 'node:test'
import assert from 'node:assert/strict'
import { Oracle, prepare } from './ledger.ts'
import { fixtures } from './data.ts'
const [a, b] = fixtures()
assert(a && b)
const { key, body } = a.events[0]!
test('two tenants, same identifiers, independent totals', () => {
  const db = new Oracle()
  for (const f of [a!, b!])
    for (const e of f.events) db.post(f.tenant, e.key, e.body)
  for (const [name, total] of [
    ['orchid', 23715],
    ['cedar', 47430],
  ] as const) {
    assert.equal(db.rows(name).length, 90)
    assert.equal(
      db.rows(name).reduce((n, x) => n + x.paise, 0),
      total,
    )
  }
})
test('lost response followed by 100 sequential retries', () => {
  const db = new Oracle()
  db.post('a', key, body)
  for (let i = 0; i < 100; i++) assert.equal(db.post('a', key, body).paise, 25)
  assert.equal(db.rows('a').length, 1)
})
test('reject remapped key, event or changed amount', () => {
  const db = new Oracle()
  db.post('a', key, body)
  assert.throws(() => db.post('a', 'new', body), /CONFLICT/)
  assert.throws(() => db.post('a', key, { ...body, units: 3 }), /CONFLICT/)
  assert.throws(
    () => db.post('a', key, { ...body, eventId: 'new' }),
    /CONFLICT/,
  )
})
test('simulated abort and retry', () => {
  const db = new Oracle()
  assert.throws(() => db.post('a', key, body, true), /ABORT/)
  assert.equal(db.rows('a').length, 0)
  db.post('a', key, body)
  assert.equal(db.rows('a').length, 1)
})
test('invalid data and tenant injection', () => {
  for (const units of [0, -1, 0.1, NaN, 1000001])
    assert.throws(() => prepare(key, { ...body, units }))
  const injected = { ...body, tenant: 'b' }
  assert.throws(() => prepare(key, injected))
})
