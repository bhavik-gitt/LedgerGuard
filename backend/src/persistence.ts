import { randomUUID } from 'node:crypto'
import type { Connection } from 'mongoose'
import type { RedisClientType } from 'redis'
import { prepare, resolve, type Receipt, type Usage } from './ledger.ts'

// Call once per authenticated registry entry. Never pass a request-selected connection.
export async function openLedger(
  connection: Connection,
  redis: RedisClientType,
  tenant: string,
) {
  const db = connection.db
  if (!db || !/^[a-z0-9_-]{1,64}$/.test(tenant)) throw Error('NOT_READY')
  const entries = db.collection<Receipt>('entries')
  const counters = db.collection<{ _id: string; paise: number }>('counters')
  const outbox = db.collection<{ _id: string; kind: string }>('outbox')
  await entries.createIndex({ key: 1 }, { unique: true })
  await entries.createIndex({ eventId: 1 }, { unique: true })
  await entries.createIndex({ occurredAt: 1, resource: 1 })
  await counters.createIndex({ paise: 1 })
  await outbox.createIndex({ kind: 1 })
  return async function post(key: string, body: Usage) {
    const next = prepare(key, body)
    const lock = 'lg:' + tenant + ':' + key,
      owner = randomUUID()
    if (!(await redis.set(lock, owner, { NX: true, PX: 15000 })))
      throw Error('BUSY_RETRY_SAME_KEY')
    const filter = { $or: [{ key }, { eventId: next.eventId }] }
    try {
      return await connection.transaction(
        async (session) => {
          const old = await entries.findOne(filter, {
            session,
            projection: { _id: 0 },
          })
          if (old) return resolve([old], next)
          await entries.insertOne({ ...next }, { session })
          const updated = await counters.updateOne(
            {
              _id: 'INR',
              paise: { $lte: Number.MAX_SAFE_INTEGER - next.paise },
            },
            { $inc: { paise: next.paise } },
            { upsert: true, session },
          )
          if (!updated.matchedCount && !updated.upsertedCount)
            throw Error('COUNTER_FAILURE')
          await outbox.insertOne(
            { _id: next.eventId, kind: 'ledger.posted' },
            { session },
          )
          return next
        },
        {
          readPreference: 'primary',
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
        },
      )
    } catch (error) {
      // The write may have committed even if the caller received a timeout.
      const old = await entries.findOne(filter, {
        projection: { _id: 0 },
        readConcern: { level: 'majority' },
      })
      if (old) return resolve([old], next)
      throw error
    } finally {
      try {
        await redis.eval(
          "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end",
          { keys: [lock], arguments: [owner] },
        )
      } catch {
        console.warn('Lock cleanup failed. Await lease expiry.')
      }
    }
  }
}
