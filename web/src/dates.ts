// Date maths on YYYY-MM-DD strings. Everything goes through UTC so the
// browser's time zone (and DST) can never shift a day.

const MS_PER_DAY = 86_400_000

function parse(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`invalid date: ${iso}`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function format(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function isValidDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  return format(parse(iso)) === iso
}

export function addDays(iso: string, days: number): string {
  return format(parse(iso) + days * MS_PER_DAY)
}

export function shiftRange(from: string, to: string, days: number) {
  return { from: addDays(from, days), to: addDays(to, days) }
}

// Monday of the week containing the date (weeks run Monday-Sunday).
export function mondayOf(iso: string): string {
  const dow = new Date(parse(iso)).getUTCDay() // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7))
}

export function todayLocal(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "29 Dec"; with the year ("29 Dec 2025") when withYear is set.
export function formatShort(iso: string, withYear = false): string {
  const [y, m, d] = iso.split('-').map(Number)
  const base = `${d} ${MONTHS[m - 1]}`
  return withYear ? `${base} ${y}` : base
}

// Header labels for a list of week starts: the year is shown on the first
// column and wherever it changes from the previous one.
export function weekLabels(weeks: string[]): string[] {
  return weeks.map((w, i) => {
    const year = w.slice(0, 4)
    const showYear = i === 0 || weeks[i - 1].slice(0, 4) !== year
    return formatShort(w, showYear)
  })
}
