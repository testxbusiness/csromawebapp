'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { Check, Download, LockKeyhole, Share2, Sparkles } from 'lucide-react'
import { appendSubjectProfile, useAccessibleProfiles } from '@/context/AccessibleProfileContext'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui'
import type { AdventTeamCode } from '@/lib/advent-calendar/teams'

type DayStatus = 'blocked' | 'available' | 'opened'
type AdventTeam = { id: string; name: string; code: AdventTeamCode }
type CalendarPayload = {
  teams: AdventTeam[]
  calendar: null | { year: number; team: AdventTeam; days: { day: number; status: DayStatus }[] }
  today?: { year: number; month: number; day: number }
  simulationDate?: string | null
  error?: string
}
type OpenedCardPayload = { imageUrl: string; imageAlt: string; error?: string }

const STATUS_LABEL: Record<DayStatus, string> = {
  blocked: 'Bloccato', available: 'Disponibile', opened: 'Aperto',
}

export default function AdventCalendar({ initialTeamId = '' }: { initialTeamId?: string }) {
  const { selectedProfileId } = useAccessibleProfiles()
  const [payload, setPayload] = useState<CalendarPayload | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerDay, setViewerDay] = useState<number | null>(null)
  const [viewerLoading, setViewerLoading] = useState(false)
  const [viewerError, setViewerError] = useState<string | null>(null)
  const [openedCard, setOpenedCard] = useState<OpenedCardPayload | null>(null)
  const [cardActionMessage, setCardActionMessage] = useState<string | null>(null)
  const [cardActionPending, setCardActionPending] = useState<'save' | 'share' | null>(null)
  const openingRequestId = useRef(0)
  const previousProfileId = useRef(selectedProfileId)

  useEffect(() => {
    if (previousProfileId.current === selectedProfileId) return
    previousProfileId.current = selectedProfileId
    openingRequestId.current += 1
    setSelectedTeamId('')
    setViewerOpen(false)
    setViewerLoading(false)
    setViewerError(null)
    setOpenedCard(null)
    setCardActionMessage(null)
    setCardActionPending(null)
  }, [selectedProfileId])

  useEffect(() => {
    const controller = new AbortController()
    const base = '/api/athlete/advent-calendar'
    const url = appendSubjectProfile(base, selectedProfileId)
    const requestUrl = new URL(url, window.location.origin)
    if (selectedTeamId) requestUrl.searchParams.set('teamId', selectedTeamId)

    setLoading(true)
    setError(null)
    fetch(requestUrl, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json() as CalendarPayload
        if (!response.ok) throw new Error(result.error || 'Impossibile caricare il calendario.')
        setPayload(result)
        if (result.calendar?.team.id && (!selectedTeamId || !result.teams.some((team) => team.id === selectedTeamId))) {
          setSelectedTeamId(result.calendar.team.id)
        }
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return
        setError(cause instanceof Error ? cause.message : 'Impossibile caricare il calendario.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })

    return () => controller.abort()
  }, [selectedProfileId, selectedTeamId])

  const days = payload?.calendar?.days ?? Array.from({ length: 24 }, (_, index) => ({ day: index + 1, status: 'blocked' as const }))
  const openedCount = useMemo(() => days.filter((day) => day.status === 'opened').length, [days])
  const availableCount = useMemo(() => days.filter((day) => day.status === 'available').length, [days])

  const closeViewer = () => {
    openingRequestId.current += 1
    setViewerOpen(false)
    setViewerLoading(false)
    setViewerError(null)
    setOpenedCard(null)
    setCardActionMessage(null)
    setCardActionPending(null)
  }

  const openDay = async (day: number) => {
    const teamId = payload?.calendar?.team.id
    if (!teamId) return
    const requestId = ++openingRequestId.current
    setViewerDay(day)
    setViewerOpen(true)
    setViewerLoading(true)
    setViewerError(null)
    setOpenedCard(null)
    setCardActionMessage(null)
    setCardActionPending(null)

    try {
      const url = appendSubjectProfile('/api/athlete/advent-calendar/open', selectedProfileId)
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ teamId, day }),
      })
      const result = await response.json() as OpenedCardPayload
      if (!response.ok) throw new Error(result.error || 'Impossibile aprire questa card.')
      if (openingRequestId.current !== requestId) return
      setOpenedCard(result)
      setPayload((current) => current?.calendar?.team.id !== teamId ? current : {
        ...current,
        calendar: {
          ...current.calendar!,
          days: current.calendar!.days.map((item) => item.day === day ? { ...item, status: 'opened' } : item),
        },
      })
    } catch (cause) {
      if (openingRequestId.current === requestId) {
        setViewerError(cause instanceof Error ? cause.message : 'Impossibile aprire questa card.')
      }
    } finally {
      if (openingRequestId.current === requestId) setViewerLoading(false)
    }
  }

  const fetchCardFile = async () => {
    if (!openedCard || !viewerDay) throw new Error('La card non è disponibile.')
    const response = await fetch(openedCard.imageUrl)
    if (!response.ok) throw new Error('Non riesco a recuperare la card. Riapri la casella e riprova.')
    const blob = await response.blob()
    const mimeType = blob.type || 'image/jpeg'
    const extension = mimeType.split('/')[1]?.split(';')[0]?.replace('jpeg', 'jpg') || 'jpg'
    const fileName = `csroma-avvento-2026-${String(viewerDay).padStart(2, '0')}.${extension}`
    return new File([blob], fileName, { type: mimeType })
  }

  const downloadCardFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = file.name
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  const saveCard = async () => {
    if (cardActionPending) return
    setCardActionPending('save')
    try {
      const file = await fetchCardFile()
      downloadCardFile(file)
      setCardActionMessage('Card salvata sul dispositivo.')
    } catch (cause) {
      setCardActionMessage(cause instanceof Error ? cause.message : 'Non riesco a salvare la card.')
    } finally {
      setCardActionPending(null)
    }
  }

  const shareCard = async () => {
    if (cardActionPending) return
    setCardActionPending('share')
    try {
      const file = await fetchCardFile()
      const shareTitle = viewerDay ? `La tua sorpresa del ${viewerDay} Dicembre` : 'La tua sorpresa'
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ title: shareTitle, text: shareTitle, files: [file] })
          setCardActionMessage('Card condivisa.')
          return
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === 'AbortError') return
        }
      }

      if (navigator.clipboard?.write && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })])
          setCardActionMessage('Immagine copiata: incollala nella chat o nell’app che preferisci.')
          return
        } catch {
          // Some browsers expose ClipboardItem but support only specific image types.
        }
      }

      downloadCardFile(file)
      setCardActionMessage('Condivisione diretta non supportata: ho salvato la card sul dispositivo.')
    } catch (cause) {
      setCardActionMessage(cause instanceof Error ? cause.message : 'Non riesco a condividere la card.')
    } finally {
      setCardActionPending(null)
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-4 pb-12 pt-5 sm:px-6 lg:px-8" aria-labelledby="advent-title">
      <div className="relative overflow-hidden rounded-3xl bg-[#10264d] px-6 py-8 text-white shadow-[0_14px_36px_rgba(16,38,77,.18)] sm:px-10 sm:py-10">
        <div className="pointer-events-none absolute -right-14 -top-16 h-64 w-64 rounded-full border border-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-2 -top-4 h-40 w-40 rounded-full border border-white/10" aria-hidden="true" />
        <div className="relative flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <Image src="/images/new_csroma_logo_no_bg.svg" alt="C.S. Roma" width={78} height={78} className="mb-5 h-14 w-14 object-contain" priority />
            <h1 id="advent-title" className="max-w-lg text-3xl font-bold leading-tight tracking-[-0.025em] sm:text-4xl">Il Natale si gioca insieme</h1>
            <p className="mt-3 max-w-lg text-sm leading-6 text-blue-100 sm:text-base">Ogni giorno una nuova sorpresa: torna qui e scopri cosa ti aspetta.</p>
          </div>
          {payload?.teams && payload.teams.length > 1 ? (
            <label className="w-full max-w-xs text-sm font-semibold text-white sm:w-56">
              La tua squadra
              <select value={selectedTeamId || payload.calendar?.team.id || ''} onChange={(event) => { closeViewer(); setSelectedTeamId(event.target.value) }} className="mt-2 min-h-11 w-full rounded-xl border border-white/30 bg-white px-3 text-sm font-medium text-[#10264d] outline-none focus-visible:ring-4 focus-visible:ring-[#f5ce3f]/50">
                {payload.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </label>
          ) : payload?.calendar?.team ? (
            <p className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold">{payload.calendar.team.name}</p>
          ) : null}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[color:var(--cs-ink)]">Dicembre 2026</h2>
          {payload?.simulationDate ? <p role="status" className="mt-1 text-xs font-semibold text-amber-800">Simulazione locale · {payload.simulationDate}</p> : null}
          <p className="mt-1 text-sm text-[color:var(--cs-ink-muted)]" aria-live="polite">
            {loading ? 'Caricamento del calendario…' : payload?.calendar ? `${openedCount} ${openedCount === 1 ? 'sorpresa aperta' : 'sorprese aperte'}${availableCount ? ` · ${availableCount} ${availableCount === 1 ? 'disponibile' : 'disponibili'}` : ''}` : 'Il calendario della tua squadra non è ancora stato pubblicato.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-[color:var(--cs-ink-muted)]" aria-label="Legenda del calendario">
          <span className="inline-flex items-center gap-1.5"><LockKeyhole size={14} aria-hidden="true" /> Bloccato</span>
          <span className="inline-flex items-center gap-1.5"><Sparkles size={14} aria-hidden="true" /> Disponibile</span>
          <span className="inline-flex items-center gap-1.5"><Check size={14} aria-hidden="true" /> Aperto</span>
        </div>
      </div>

      {error ? <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p> : null}
      {!loading && !error && payload?.teams.length === 0 ? <p className="mt-5 rounded-xl border border-[color:var(--cs-border-canonical)] bg-white px-4 py-4 text-sm text-[color:var(--cs-ink-muted)]">Non risulta una squadra PVA1 o PVA2 associata a questo profilo.</p> : null}

      <ol className={`mt-5 grid grid-cols-4 gap-2.5 sm:grid-cols-6 sm:gap-3.5 lg:grid-cols-6 lg:gap-4 ${loading ? 'opacity-60' : ''}`} aria-label="Giorni del calendario dell’Avvento">
        {days.map(({ day, status }) => {
          const isChristmasEve = day === 24
          const tileClass = `cs-advent-day cs-advent-day--${status} relative flex aspect-square min-h-[68px] w-full flex-col items-center justify-center rounded-2xl border p-2 transition-[transform,box-shadow] duration-200 ${isChristmasEve ? 'ring-2 ring-[#d6ad20] ring-offset-2' : ''}`
          const contents = <>
            <span className="absolute left-2 top-1.5 text-[10px] font-semibold uppercase tracking-wide">{isChristmasEve ? 'Vigilia' : 'Dic'}</span>
            <span className="mt-2 text-2xl font-bold tabular-nums leading-none sm:text-3xl">{day}</span>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold leading-none sm:text-xs">
              {status === 'blocked' ? <LockKeyhole size={12} aria-hidden="true" /> : null}
              {status === 'available' ? <Sparkles size={12} aria-hidden="true" /> : null}
              {status === 'opened' ? <Check size={12} aria-hidden="true" /> : null}
              <span className="sr-only sm:not-sr-only">{STATUS_LABEL[status]}</span>
            </span>
          </>
          return (
            <li key={day} className="min-w-0" aria-label={`${day} dicembre, ${STATUS_LABEL[status]}`}>
              {status === 'blocked'
                ? <div className={tileClass} aria-hidden="true">{contents}</div>
                : <button type="button" disabled={loading} className={`${tileClass} cursor-pointer hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-wait disabled:hover:translate-y-0 disabled:hover:shadow-none`} onClick={() => void openDay(day)} aria-label={`${status === 'opened' ? 'Rivedi' : 'Apri'} la sorpresa del ${day} dicembre`}>{contents}</button>}
            </li>
          )
        })}
      </ol>
      {!loading && payload?.calendar === null && payload.teams.length > 0 ? <p className="mt-4 text-center text-xs text-[color:var(--cs-ink-muted)]">Le finestre si attiveranno dal 1° dicembre, quando il calendario sarà pubblicato.</p> : null}

      <Dialog open={viewerOpen} onOpenChange={(open) => { if (!open) closeViewer() }}>
        <DialogContent aria-describedby={undefined} className="cs-modal--centered cs-modal--xl !max-w-5xl !bg-[#10264d] !p-4 text-white sm:!p-6">
          <DialogHeader className="!border-white/20 !text-white">
            <DialogTitle className="!text-white">{viewerDay ? `La tua sorpresa del ${viewerDay} Dicembre` : 'La tua sorpresa'}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-48 items-center justify-center rounded-2xl bg-white p-2 sm:min-h-64 sm:p-4" aria-live="polite">
            {viewerLoading ? <p className="px-4 py-10 text-center text-sm font-medium text-[#10264d]">Sto aprendo la tua sorpresa…</p> : null}
            {!viewerLoading && viewerError ? <div className="px-4 py-8 text-center text-sm text-[#10264d]"><p role="alert" className="font-semibold">{viewerError}</p><button type="button" className="mt-4 rounded-lg bg-[#10264d] px-4 py-2 font-semibold text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#d6ad20]" onClick={() => viewerDay && void openDay(viewerDay)}>Riprova</button></div> : null}
            {!viewerLoading && !viewerError && openedCard ? <Image src={openedCard.imageUrl} alt={openedCard.imageAlt} width={1200} height={1600} unoptimized className="block h-auto max-h-[min(72dvh,800px)] w-auto max-w-full object-contain" onError={() => setViewerError('Immagine non più disponibile. Riapri la casella per richiedere un nuovo collegamento.')} /> : null}
          </div>
          {openedCard ? (
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button type="button" disabled={cardActionPending !== null} onClick={() => void saveCard()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#10264d] transition-colors hover:bg-blue-50 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#f5ce3f] disabled:cursor-wait disabled:opacity-70">
                <Download size={17} aria-hidden="true" /> {cardActionPending === 'save' ? 'Salvataggio…' : 'Salva sul dispositivo'}
              </button>
              <button type="button" disabled={cardActionPending !== null} onClick={() => void shareCard()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[color:var(--cs-gold)] bg-[color:var(--cs-gold)] px-4 py-2.5 text-sm font-semibold text-[#10264d] transition-colors hover:brightness-105 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#f5ce3f] disabled:cursor-wait disabled:opacity-70">
                <Share2 size={17} aria-hidden="true" /> {cardActionPending === 'share' ? 'Condivisione…' : 'Condividi'}
              </button>
            </div>
          ) : null}
          {cardActionMessage ? <p className="mt-3 text-center text-sm text-blue-100" role="status">{cardActionMessage}</p> : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
