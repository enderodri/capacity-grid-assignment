export type WeekCell = { allocated: number; capacity: number }

export type PersonRow = {
  id: number
  name: string
  weekly_hours: number
  weeks: WeekCell[]
}

export type CapacityResponse = {
  from: string
  to: string
  weeks: string[]
  total: number
  limit: number
  offset: number
  people: PersonRow[]
}

export type CapacityQuery = {
  from: string
  to: string
  limit?: number
  offset?: number
  q?: string
  personId?: number
}

export type UpdatedPerson = { id: number; name: string; weekly_hours: number }

export class ApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

async function readJSON<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // 502–504 come from the dev proxy when the API is down: say so in words a manager understands.
    let message =
      res.status >= 502 && res.status <= 504
        ? 'Couldn’t reach the server — try again.'
        : `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body && typeof body.error === 'string') message = body.error
    } catch {
      // non-JSON error body: keep the generic message
    }
    throw new ApiError(message)
  }
  return (await res.json()) as T
}

export async function fetchCapacity(q: CapacityQuery, signal?: AbortSignal): Promise<CapacityResponse> {
  const params = new URLSearchParams({ from: q.from, to: q.to })
  if (q.limit !== undefined) params.set('limit', String(q.limit))
  if (q.offset !== undefined) params.set('offset', String(q.offset))
  if (q.q) params.set('q', q.q)
  if (q.personId !== undefined) params.set('person_id', String(q.personId))
  const res = await fetch(`/api/capacity?${params}`, { signal })
  return readJSON<CapacityResponse>(res)
}

export async function updateWeeklyHours(id: number, weeklyHours: number): Promise<UpdatedPerson> {
  const res = await fetch(`/api/people/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ weekly_hours: weeklyHours }),
  })
  return readJSON<UpdatedPerson>(res)
}
