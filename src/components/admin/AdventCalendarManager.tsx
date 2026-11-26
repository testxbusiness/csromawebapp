'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { AlertCircle, Check, Eye, ImagePlus, LoaderCircle, Upload } from 'lucide-react'
import { createClient as createSupabaseClient } from '@/lib/supabase/client'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui'
import { mapAdventBulkFiles } from '@/lib/advent-calendar/admin-upload'
import type { AdventTeamCode } from '@/lib/advent-calendar/teams'

type Team = { id: string; code: AdventTeamCode; name: string }
type CalendarCard = { day: number; storagePath: string | null; altText: string | null; previewUrl: string | null }
type LibraryImage = { storagePath: string; previewUrl: string }
type AdminCalendarData = {
  teams: Team[]
  selectedTeam: Team | null
  campaign: { id: string; campaign_year: number; status: 'draft' | 'published' | 'archived'; published_at: string | null } | null
  cards: CalendarCard[]
  libraryImages: LibraryImage[]
  summary?: { availableCount: number; missingCount: number; canPublish: boolean }
  error?: string
}
type UploadEntry = { day: number; file: File }
type DetectedImage = { mime: 'image/png' | 'image/jpeg' | 'image/webp'; extension: 'png' | 'jpg' | 'webp' }

const FILE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'
const EMPTY_CARDS: CalendarCard[] = []

async function detectImageFormat(file: File): Promise<DetectedImage | null> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value)
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', extension: 'png' }
  if (starts(0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', extension: 'jpg' }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp' }
  }
  return null
}

export default function AdventCalendarManager() {
  const supabase = useMemo(() => createSupabaseClient(), [])
  const [data, setData] = useState<AdminCalendarData | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [uploadingDays, setUploadingDays] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [bulkFiles, setBulkFiles] = useState<File[]>([])
  const [bulkConfirmationOpen, setBulkConfirmationOpen] = useState(false)
  const [publishConfirmationOpen, setPublishConfirmationOpen] = useState(false)
  const [previewDay, setPreviewDay] = useState<number | null>(null)
  const [selectingDay, setSelectingDay] = useState<number | null>(null)
  const [failedDays, setFailedDays] = useState<number[]>([])

  const load = useCallback(async (teamId = selectedTeamId) => {
    setLoading(true)
    setError(null)
    try {
      const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : ''
      const response = await fetch(`/api/admin/advent-calendar${query}`, { cache: 'no-store' })
      const result = await response.json() as AdminCalendarData
      if (!response.ok) throw new Error(result.error || 'Impossibile caricare il pannello Avvento.')
      setData(result)
      if (!teamId && result.selectedTeam?.id) setSelectedTeamId(result.selectedTeam.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile caricare il pannello Avvento.')
    } finally {
      setLoading(false)
    }
  }, [selectedTeamId])

  useEffect(() => { void load() }, [load])

  const selectedTeam = data?.teams.find((team) => team.id === selectedTeamId) ?? data?.selectedTeam ?? null
  const cards = data?.cards ?? EMPTY_CARDS
  const cardByDay = useMemo(() => new Map(cards.map((card) => [card.day, card])), [cards])
  const bulkMapping = useMemo(() => mapAdventBulkFiles(bulkFiles), [bulkFiles])
  const availableLibraryImages = useMemo(
    () => (data?.libraryImages ?? []).filter((image) => !cards.some((card) => card.day !== selectingDay && card.storagePath === image.storagePath)),
    [cards, data?.libraryImages, selectingDay]
  )

  const registerUploads = async (team: Team, entries: Array<{ day: number; storagePath: string }>) => {
    const response = await fetch('/api/admin/advent-calendar/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ teamId: team.id, entries }),
    })
    const result = await response.json() as { registered?: Array<{ day_number: number }>; error?: string }
    if (!response.ok) throw new Error(result.error || 'Impossibile registrare le immagini caricate.')
    return result.registered ?? []
  }

  const uploadEntries = async (entries: UploadEntry[], team: Team) => {
    if (!entries.length) return
    setBusy(true)
    setError(null)
    setNotice(null)
    setFailedDays([])
    setUploadingDays(entries.map((entry) => entry.day))
    const results: Array<{ day: number; storagePath: string; error?: string }> = []

    try {
      const uploaded: Array<{ day: number; storagePath: string }> = []
      for (let offset = 0; offset < entries.length; offset += 3) {
        const batch = entries.slice(offset, offset + 3)
        const batchResults = await Promise.all(batch.map(async ({ day, file }) => {
          if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
            return { day, error: file.size === 0 ? 'File vuoto' : 'Supera il limite di 10 MB' }
          }
          const format = await detectImageFormat(file)
          if (!format) return { day, error: 'Il file non contiene un’immagine PNG, JPEG o WebP valida' }

          const existingPath = cardByDay.get(day)?.storagePath
          const storagePath = existingPath ?? `${team.code}/2026/${String(day).padStart(2, '0')}.${format.extension}`
          const { error: uploadError } = await supabase.storage.from('advent-cards').upload(storagePath, file, {
            cacheControl: '0',
            contentType: format.mime,
            upsert: true,
          })
          if (uploadError) return { day, error: uploadError.message }
          return { day, storagePath }
        }))

        for (const result of batchResults) {
          if (result.error) results.push({ day: result.day, storagePath: '', error: result.error })
          else {
            results.push({ day: result.day, storagePath: result.storagePath! })
            uploaded.push({ day: result.day, storagePath: result.storagePath! })
          }
        }
      }

      if (uploaded.length) {
        try {
          await registerUploads(team, uploaded)
        } catch (cause) {
          throw new Error(`${cause instanceof Error ? cause.message : 'Errore di registrazione'} I file sono nello Storage ma non ancora associati alle caselle; ripeti il caricamento per completare.`)
        }
      }

      const failures = results.filter((result) => result.error)
      setFailedDays(failures.map((item) => item.day))
      if (failures.length) {
        const completed = uploaded.length
        setError(`Caricamento parziale: ${completed} ${completed === 1 ? 'immagine completata' : 'immagini completate'}; ${failures.map((item) => `giorno ${item.day} (${item.error})`).join(', ')}.`)
      } else {
        setNotice(`${uploaded.length} ${uploaded.length === 1 ? 'immagine caricata e registrata' : 'immagini caricate e registrate'} correttamente.`)
      }
      await load(team.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Errore durante il caricamento delle immagini.')
      await load(team.id)
    } finally {
      setUploadingDays([])
      setBusy(false)
    }
  }

  const handleSingleFile = (day: number, file?: File) => {
    if (file && selectedTeam && data?.campaign?.status === 'draft') void uploadEntries([{ day, file }], selectedTeam)
  }

  const handleBulkSelection = (files: File[]) => {
    setBulkFiles(files)
    setBulkConfirmationOpen(files.length > 0)
    setError(null)
    setNotice(null)
  }

  const confirmBulkUpload = () => {
    if (!selectedTeam || !bulkMapping.valid) return
    setBulkConfirmationOpen(false)
    const files = bulkMapping.rows.map(({ day, file }) => ({ day, file }))
    setBulkFiles([])
    void uploadEntries(files, selectedTeam)
  }

  const selectExistingImage = async (day: number, storagePath: string) => {
    if (!selectedTeam) return
    setBusy(true)
    setError(null)
    setNotice(null)
    setUploadingDays([day])
    try {
      const response = await fetch('/api/admin/advent-calendar/select-existing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ teamId: selectedTeam.id, day, storagePath }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Impossibile associare l’immagine alla casella.')
      setSelectingDay(null)
      setNotice(`Immagine del giorno ${String(day).padStart(2, '0')} aggiornata.`)
      await load(selectedTeam.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile associare l’immagine alla casella.')
    } finally {
      setUploadingDays([])
      setBusy(false)
    }
  }

  const publish = async () => {
    if (!selectedTeam) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch('/api/admin/advent-calendar/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ teamId: selectedTeam.id, confirm: true }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Impossibile pubblicare il calendario.')
      setPublishConfirmationOpen(false)
      setNotice(`Calendario ${selectedTeam.name} pubblicato.`)
      await load(selectedTeam.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile pubblicare il calendario.')
    } finally {
      setBusy(false)
    }
  }

  const isDraft = data?.campaign?.status === 'draft'
  const previewCard = previewDay ? cardByDay.get(previewDay) : null

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-2xl border border-[color:var(--cs-border-canonical)] bg-[color:var(--cs-surface)] p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
        <div className="min-w-0 flex-1">
          <label htmlFor="advent-admin-team" className="mb-1.5 block text-sm font-semibold text-[color:var(--cs-text)]">Squadra</label>
          <select id="advent-admin-team" value={selectedTeamId} onChange={(event) => {
            const nextTeamId = event.target.value
            setSelectedTeamId(nextTeamId)
            setData((current) => current ? {
              ...current,
              selectedTeam: current.teams.find((team) => team.id === nextTeamId) ?? null,
              campaign: null,
              cards: [],
              summary: undefined,
            } : current)
            setNotice(null)
            setError(null)
          }} disabled={loading || busy || !data?.teams.length} className="cs-select w-full max-w-sm">
            {data?.teams.map((team) => <option key={team.id} value={team.id}>{team.name} · {team.code}</option>)}
          </select>
          <p className="mt-2 text-sm text-[color:var(--cs-text-secondary)]">Anteprima admin disponibile indipendentemente dalla data di apertura agli atleti.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => void load()} disabled={loading || busy}>Aggiorna</Button>
          <Button type="button" onClick={() => setPublishConfirmationOpen(true)} disabled={!data?.summary?.canPublish || busy}>
            {data?.campaign?.status === 'published' ? 'Pubblicato' : 'Pubblica calendario'}
          </Button>
        </div>
      </section>

      {loading ? <div role="status" className="rounded-xl bg-[color:var(--cs-surface-subdued)] p-5 text-sm text-[color:var(--cs-text-secondary)]">Caricamento delle card…</div> : null}
      {error ? <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</p> : null}
      {notice ? <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"><Check size={18} className="mt-0.5 shrink-0" />{notice}</p> : null}

      {!loading && data?.campaign ? (
        <>
          <section className="flex flex-col gap-4 rounded-2xl bg-[#10264d] p-4 text-white sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <h2 className="text-lg font-bold">Stato del calendario</h2>
              <p className="mt-1 text-sm text-blue-100">{data.campaign.status === 'published' ? 'Pubblicato' : 'Bozza'} · {data.summary?.availableCount ?? 0}/24 immagini presenti e verificate</p>
            </div>
            <label className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${isDraft && !busy ? 'bg-white text-[#10264d] hover:bg-blue-50' : 'cursor-not-allowed bg-white/15 text-white/60'}`}>
              {busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Upload size={17} aria-hidden="true" />}
              Seleziona 24 immagini
              <input type="file" multiple accept={FILE_ACCEPT} disabled={!isDraft || busy} className="sr-only" onChange={(event) => { handleBulkSelection(Array.from(event.target.files ?? [])); event.currentTarget.value = '' }} />
            </label>
          </section>

          {data.campaign.status === 'published' ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Calendario pubblicato: le caselle sono in sola lettura. Per sostituire immagini serve una procedura di modifica dedicata.</p> : null}
          {!isDraft ? null : <p className="text-sm text-[color:var(--cs-text-secondary)]">Per il caricamento multiplo seleziona 24 file chiamati 01.webp, 02.webp, …, 24.webp (sono accettati anche PNG e JPEG). Verifica l’abbinamento prima di confermare.</p>}

          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" aria-label="Stato delle 24 card">
            {cards.map((card) => {
              const uploading = uploadingDays.includes(card.day)
              const isAvailable = Boolean(card.previewUrl)
              return (
                <li key={card.day} className="overflow-hidden rounded-2xl border border-[color:var(--cs-border-canonical)] bg-[color:var(--cs-surface)]">
                  <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
                    <h3 className="text-sm font-bold text-[color:var(--cs-text)]">Giorno {String(card.day).padStart(2, '0')}</h3>
                    <span className={`text-xs font-semibold ${isAvailable ? 'text-emerald-700' : 'text-[color:var(--cs-text-secondary)]'}`}>{isAvailable ? 'Pronta' : 'Da caricare'}</span>
                  </div>
                  <div className="relative aspect-[4/5] overflow-hidden bg-[color:var(--cs-surface-subdued)]">
                    {card.previewUrl ? <Image src={card.previewUrl} alt={card.altText || `Anteprima card del giorno ${card.day}`} fill unoptimized sizes="(max-width: 640px) 45vw, (max-width: 1280px) 25vw, 16vw" className="object-cover" /> : <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-xs text-[color:var(--cs-text-secondary)]"><ImagePlus size={24} aria-hidden="true" />Nessuna anteprima</div>}
                    {uploading ? <div className="absolute inset-0 grid place-items-center bg-[#10264d]/75 text-white" role="status"><LoaderCircle size={26} className="animate-spin" /><span className="sr-only">Caricamento giorno {card.day}</span></div> : null}
                    {failedDays.includes(card.day) ? <span className="absolute bottom-2 left-2 rounded-md bg-red-700 px-2 py-1 text-xs font-semibold text-white">Errore upload</span> : null}
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2">
                    <label className={`inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[color:var(--cs-border-canonical)] px-2 text-xs font-semibold text-[color:var(--cs-text)] hover:bg-[color:var(--cs-surface-subdued)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[color:var(--cs-focus-ring)] ${!isDraft || busy ? 'pointer-events-none opacity-50' : ''}`}>
                      <Upload size={14} aria-hidden="true" />{isAvailable ? 'Sostituisci' : 'Carica'}
                      <input type="file" accept={FILE_ACCEPT} disabled={!isDraft || busy} className="sr-only" aria-label={`${isAvailable ? 'Sostituisci' : 'Carica'} immagine del giorno ${card.day}`} onChange={(event) => { handleSingleFile(card.day, event.currentTarget.files?.[0]); event.currentTarget.value = '' }} />
                    </label>
                    {isDraft ? <button type="button" disabled={busy} className="inline-flex min-h-10 items-center justify-center rounded-lg px-2 text-xs font-semibold text-[color:var(--cs-text)] hover:bg-[color:var(--cs-surface-subdued)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--cs-focus-ring)] disabled:opacity-50" onClick={() => setSelectingDay(card.day)}>Dal bucket</button> : null}
                    {card.previewUrl ? <button type="button" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-[color:var(--cs-text-secondary)] hover:bg-[color:var(--cs-surface-subdued)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--cs-focus-ring)]" onClick={() => setPreviewDay(card.day)} aria-label={`Anteprima integrale del giorno ${card.day}`}><Eye size={17} aria-hidden="true" /></button> : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      ) : null}
      {!loading && !data?.campaign && selectedTeam ? <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Campagna Avvento 2026 non configurata per {selectedTeam.name}. Verifica il seed locale prima di caricare le immagini.</p> : null}

      <Dialog open={bulkConfirmationOpen} onOpenChange={(open) => { if (!open) { setBulkConfirmationOpen(false); setBulkFiles([]) } }}>
        <DialogContent className="cs-modal--centered cs-modal--lg">
          <DialogHeader>
            <DialogTitle>Conferma caricamento multiplo</DialogTitle>
            <DialogDescription>Controlla l’abbinamento tra giorno e file. Nessun file è stato caricato ancora.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[48dvh] overflow-y-auto rounded-xl border border-[color:var(--cs-border-canonical)]">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-[color:var(--cs-surface-subdued)] text-xs uppercase text-[color:var(--cs-text-secondary)]"><tr><th className="px-3 py-2">Giorno</th><th className="px-3 py-2">File selezionato</th><th className="px-3 py-2">Operazione</th></tr></thead>
              <tbody>
                {bulkMapping.rows.map(({ day, file }) => <tr key={`${day}-${file.name}`} className="border-t border-[color:var(--cs-border-canonical)]"><td className="px-3 py-2 font-semibold">{String(day).padStart(2, '0')} dicembre</td><td className="max-w-[16rem] truncate px-3 py-2" title={file.name}>{file.name}</td><td className="px-3 py-2 text-xs">{cardByDay.get(day)?.previewUrl ? 'Sostituzione' : 'Nuova card'}</td></tr>)}
              </tbody>
            </table>
          </div>
          {!bulkMapping.valid ? <div role="alert" className="space-y-1 rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {bulkMapping.invalidNames.length ? <p>Nomi non riconosciuti: {bulkMapping.invalidNames.join(', ')}.</p> : null}
            {bulkMapping.duplicateDays.length ? <p>Giorni duplicati: {bulkMapping.duplicateDays.map((day) => String(day).padStart(2, '0')).join(', ')}.</p> : null}
            {bulkMapping.missingDays.length ? <p>Giorni mancanti: {bulkMapping.missingDays.map((day) => String(day).padStart(2, '0')).join(', ')}.</p> : null}
          </div> : <p className="text-sm text-[color:var(--cs-text-secondary)]">Tutti i 24 giorni sono abbinati. Se confermi, i file validi verranno caricati nello Storage privato e registrati nelle rispettive caselle.</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setBulkConfirmationOpen(false); setBulkFiles([]) }}>Annulla</Button>
            <Button type="button" onClick={confirmBulkUpload} disabled={!bulkMapping.valid || busy}>Conferma e carica 24 immagini</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={publishConfirmationOpen} onOpenChange={setPublishConfirmationOpen}>
        <DialogContent className="cs-modal--centered cs-modal--md">
          <DialogHeader>
            <DialogTitle>Pubblicare il calendario?</DialogTitle>
            <DialogDescription>La pubblicazione attiva le 24 caselle per gli atleti secondo la data di Roma. Le immagini non saranno più modificabili dal pannello.</DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-[color:var(--cs-surface-subdued)] p-3 text-sm">{selectedTeam?.name} · {data?.summary?.availableCount ?? 0}/24 card complete</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPublishConfirmationOpen(false)} disabled={busy}>Annulla</Button>
            <Button type="button" onClick={() => void publish()} disabled={busy || !data?.summary?.canPublish} loading={busy}>Conferma pubblicazione</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewDay !== null} onOpenChange={(open) => { if (!open) setPreviewDay(null) }}>
        <DialogContent className="cs-modal--centered cs-modal--xl">
          <DialogHeader>
            <DialogTitle>Anteprima card {previewDay ? String(previewDay).padStart(2, '0') : ''}</DialogTitle>
            <DialogDescription>Anteprima amministrativa completa, indipendente dalla data di apertura agli atleti.</DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[72dvh] justify-center overflow-hidden rounded-xl bg-[color:var(--cs-surface-subdued)] p-2 sm:p-4">
            {previewCard?.previewUrl ? <Image src={previewCard.previewUrl} alt={previewCard.altText || `Card del giorno ${previewDay}`} width={1200} height={1600} unoptimized className="h-auto max-h-[68dvh] w-auto max-w-full object-contain" /> : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={selectingDay !== null} onOpenChange={(open) => { if (!open && !busy) setSelectingDay(null) }}>
        <DialogContent className="cs-modal--centered cs-modal--xl">
          <DialogHeader>
            <DialogTitle>Scegli un’immagine dal bucket</DialogTitle>
            <DialogDescription>Immagini già caricate per {selectedTeam?.code}. Scegline una per il giorno {selectingDay ? String(selectingDay).padStart(2, '0') : ''}; verrà copiata nel percorso canonico della casella.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[65dvh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3 md:grid-cols-4">
            {availableLibraryImages.map((image) => (
              <button key={image.storagePath} type="button" disabled={busy} onClick={() => selectingDay && void selectExistingImage(selectingDay, image.storagePath)} className="group overflow-hidden rounded-xl border border-[color:var(--cs-border-canonical)] text-left transition hover:border-[color:var(--cs-focus-ring)] hover:ring-2 hover:ring-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--cs-focus-ring)] disabled:opacity-60">
                <span className="relative block aspect-[4/5] bg-[color:var(--cs-surface-subdued)]">
                  <Image src={image.previewUrl} alt={`Immagine ${image.storagePath.split('/').pop()}`} fill unoptimized sizes="(max-width: 640px) 45vw, 20vw" className="object-cover" />
                  {busy && uploadingDays.includes(selectingDay ?? -1) ? <span className="absolute inset-0 grid place-items-center bg-[#10264d]/70 text-white"><LoaderCircle size={24} className="animate-spin" /></span> : null}
                </span>
                <span className="block truncate px-2 py-2 text-xs font-semibold text-[color:var(--cs-text)]">{image.storagePath}</span>
              </button>
            ))}
          </div>
          {(data?.libraryImages.length ?? 0) === 0 ? <p className="rounded-lg bg-[color:var(--cs-surface-subdued)] p-4 text-sm text-[color:var(--cs-text-secondary)]">Nessuna immagine trovata nella cartella Storage di questa squadra.</p> : null}
          {(data?.libraryImages.length ?? 0) > 0 && availableLibraryImages.length === 0 ? <p className="rounded-lg bg-[color:var(--cs-surface-subdued)] p-4 text-sm text-[color:var(--cs-text-secondary)]">Tutte le immagini disponibili sono già associate ad altre caselle.</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSelectingDay(null)} disabled={busy}>Annulla</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
