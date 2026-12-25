import { useQuery } from '@tanstack/react-query'

import { SERVER_URL, throwIfNotOk } from './useHono'

// The part of bull-board's queues response that we read
type QueuesResponse = {
  queues: { counts: Record<'waiting' | 'active' | 'failed', number> }[]
}

export function useQueues() {
  return useQuery({
    queryKey: ['queues'],
    refetchInterval: (query) => (query.state.data?.inProgress ? 1000 : false),
    queryFn: async () => {
      const res = await fetch(`${SERVER_URL}/dashboard/api/queues`)
      await throwIfNotOk(res)
      const data = (await res.json()) as QueuesResponse

      const [waiting, active, failed] = ['waiting', 'active', 'failed'].map(
        (status) =>
          data.queues.reduce(
            (acc, queue) =>
              acc + queue.counts[status as keyof typeof queue.counts],
            0
          )
      )

      return {
        failed,
        inProgress: active + waiting,
      }
    },
  })
}
