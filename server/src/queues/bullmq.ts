import { Job, Queue, type QueueOptions, Worker } from 'bullmq'

import { redis } from './redis'

const bullMqOptions: QueueOptions = {
  connection: redis,
  prefix: 'evm-portfolio',
}

export function createQueue<T>(name: string) {
  return new Queue<T>(name, bullMqOptions)
}

export function createWorker<T>(
  queue: Queue<T>,
  jobHandler: (job: Job) => Promise<void>
) {
  const worker = new Worker<T>(queue.name, jobHandler, {
    ...bullMqOptions,
    removeOnComplete: { count: 100 },
    concurrency: 5,
  })

  // TODO: maybe send webhook to client with realtime job updates ?
  // https://docs.bullmq.io/guide/jobs/getters

  return worker
}
