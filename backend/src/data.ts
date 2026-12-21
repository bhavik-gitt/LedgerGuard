import { writeFileSync } from 'node:fs'
import { prices, prepare, type Usage } from './ledger.ts'
export function fixtures(days = 30) {
  if (!Number.isInteger(days) || days < 1 || days > 3650)
    throw Error('days must be 1 to 3650')
  return ['orchid', 'cedar'].map((tenant, t) => {
    const events = Array.from({ length: days }, (_, d) =>
      (Object.keys(prices) as Array<keyof typeof prices>).map((resource, r) => {
        const eventId = 'evt-' + d + '-' + r
        const body: Usage = {
          eventId,
          resource,
          units: (d + 1) * (r + 1) * (t + 1),
          occurredAt: new Date(Date.UTC(2026, 10, d + 1, 9 + r)).toISOString(),
        }
        return { key: 'key-' + eventId, body }
      }),
    ).flat()
    return {
      tenant,
      limitPaise: [40000, 60000][t],
      events,
      expectedPaise: events.reduce(
        (sum, e) => sum + prepare(e.key, e.body).paise,
        0,
      ),
    }
  })
}
if (import.meta.main)
  writeFileSync(
    'fixtures.json',
    JSON.stringify(fixtures(Number(process.argv[2] ?? 30)), null, 2),
  )
