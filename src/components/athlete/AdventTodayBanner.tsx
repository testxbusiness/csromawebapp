'use client'

import Link from 'next/link'
import { ArrowRight, Sparkles } from 'lucide-react'
import { appendSubjectProfile } from '@/context/AccessibleProfileContext'
import type { AthleteAdventCalendarResponse } from '@/lib/athlete/advent-calendar'

export default function AdventTodayBanner({
  calendar,
  subjectProfileId,
}: {
  calendar: AthleteAdventCalendarResponse | undefined
  subjectProfileId: string | null
}) {
  if (!calendar?.calendar) return null
  const { today } = calendar
  if (today.year !== 2026 || today.month !== 12 || today.day < 1 || today.day > 31) return null
  const calendarHref = appendSubjectProfile(`/avvento?teamId=${encodeURIComponent(calendar.calendar.team.id)}`, subjectProfileId)

  return (
    <section className="relative overflow-hidden rounded-2xl bg-[#10264d] px-5 py-5 text-white shadow-[0_8px_24px_rgba(16,38,77,.16)] sm:flex sm:items-center sm:justify-between sm:gap-6 sm:px-6" aria-label="Calendario dell’Avvento">
      <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full border border-white/10" aria-hidden="true" />
      <div className="relative flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#f5ce3f]" aria-hidden="true">
          <Sparkles size={23} />
        </span>
        <div>
          <h3 className="text-base font-semibold leading-snug sm:text-lg">Il Natale si gioca insieme</h3>
          <p className="mt-1 text-sm leading-5 text-blue-100">
            24 giorni, 24 storie, 1 squadra: scopri le sorprese del {calendar.calendar.team.name}.
          </p>
        </div>
      </div>
      <Link href={calendarHref} className="relative mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#f5ce3f] px-4 py-2.5 text-sm font-semibold text-[#10264d] transition-colors hover:bg-[#ffe375] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50 sm:mt-0 sm:shrink-0">
        Apri il calendario
        <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </section>
  )
}
