import { createHash } from 'node:crypto'
export const prices = { compute: 25, storage: 10, requests: 2 } as const
export type Usage = {
  eventId: string
  resource: keyof typeof prices
  units: number
  occurredAt: string
}
export type Receipt = Usage & {
  key: string
  digest: string
  paise: number
  currency: 'INR'
  version: 1
}
export function prepare(key: string, input: Usage): Receipt {
  const { eventId, resource, units, occurredAt } = input
  if (
    Object.keys(input).sort().join() !== 'eventId,occurredAt,resource,units' ||
    ![key, eventId].every(
      (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x),
    ) ||
    typeof resource !== 'string' ||
    !Object.hasOwn(prices, resource) ||
    !Number.isSafeInteger(units) ||
    units < 1 ||
    units > 1000000 ||
    typeof occurredAt !== 'string' ||
    !Number.isFinite(Date.parse(occurredAt)) ||
    new Date(occurredAt).toISOString() !== occurredAt
  )
    throw Error('INVALID_INPUT')
  const body = { eventId, resource, units, occurredAt }
  const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex')
  return {
    ...body,
    key,
    digest,
    paise: units * prices[resource],
    currency: 'INR',
    version: 1,
  }
}
export function resolve(rows: readonly Receipt[], next: Receipt) {
  const prior = rows.find(
    (x) => x.key === next.key || x.eventId === next.eventId,
  )
  if (prior && (prior.key !== next.key || prior.digest !== next.digest))
    throw Error('CONFLICT')
  return prior ?? next
}
// Single-process test oracle only. Copy-on-write simulates an abort.
export class Oracle {
  #state = new Map<string, readonly Receipt[]>()
  rows(tenant: string) {
    return this.#state.get(tenant) ?? []
  }
  post(tenant: string, key: string, input: Usage, fail = false) {
    const current = this.rows(tenant),
      next = prepare(key, input)
    const result = resolve(current, next)
    if (result !== next) return result
    const staged = [...current, Object.freeze(next)]
    if (fail) throw Error('ABORT')
    this.#state.set(tenant, staged)
    return next
  }
}
