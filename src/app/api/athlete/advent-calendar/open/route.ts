import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireSubjectAthleteContext } from '@/server/auth/require-subject-profile'
import { getAdventDateSimulation, isAdventDayUnlocked } from '@/server/advent-calendar/date'
import { noStoreJson } from '@/server/http/no-store'

type OpeningBody = { teamId?: unknown; day?: unknown; subjectProfileId?: unknown }

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const body = await request.json().catch(() => null) as OpeningBody | null
    const { searchParams } = new URL(request.url)
    const requestedProfileId = searchParams.get('subjectProfileId')
      ?? (typeof body?.subjectProfileId === 'string' ? body.subjectProfileId : null)
    const subject = await requireSubjectAthleteContext(supabase, requestedProfileId, 'view_schedule')

    if (!body || typeof body.teamId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.teamId)
      || !Number.isInteger(body.day) || (body.day as number) < 1 || (body.day as number) > 24) {
      return noStoreJson({ error: 'Giorno o squadra non validi.' }, 400)
    }

    const day = body.day as number
    const teamId = body.teamId
    const activeTeamIds = subject.activeTeamIds ?? []
    if (!activeTeamIds.includes(teamId)) {
      return noStoreJson({ error: 'Questa card non è accessibile.' }, 404)
    }

    const { data: membership, error: membershipError } = await subject.dataClient
      .from('team_members')
      .select('team_id')
      .eq('profile_id', subject.profileId)
      .eq('team_id', teamId)
      .maybeSingle()
    if (membershipError || !membership) {
      return noStoreJson({ error: 'Questa card non è accessibile.' }, 404)
    }

    const { data: campaign, error: campaignError } = await subject.dataClient
      .from('advent_campaigns')
      .select('id, campaign_year, status')
      .eq('team_id', teamId)
      .eq('campaign_year', 2026)
      .eq('status', 'published')
      .maybeSingle()
    if (campaignError) throw campaignError
    if (!campaign) return noStoreJson({ error: 'Il calendario non è disponibile.' }, 404)

    // Check the Rome calendar date before reading/signing the card. In normal
    // operation the RPC repeats this cutoff independently in Postgres.
    if (!isAdventDayUnlocked(campaign.campaign_year, day)) {
      return noStoreJson({ error: 'Questa casella non è ancora disponibile.' }, 409)
    }

    const simulationDate = getAdventDateSimulation()
    // The simulation uses the service client only after account, subject,
    // membership, published campaign and server date have all been verified.
    const adminClient = simulationDate ? createAdminClient() : null
    const cardClient = adminClient ?? subject.dataClient
    const { data: card, error: cardError } = await cardClient
      .from('advent_cards')
      .select('storage_path, alt_text')
      .eq('campaign_id', campaign.id)
      .eq('day_number', day)
      .maybeSingle()
    if (cardError) throw cardError
    if (!card) return noStoreJson({ error: 'Questa card non è disponibile.' }, 404)

    // Production keeps the DB RPC's independent date and idempotency guards.
    // In local simulation the server date guard above is authoritative, while
    // an idempotent service upsert avoids changing local Postgres policies.
    const privilegedClient = adminClient ?? createAdminClient()
    let opening: { opening_id: string; opened_at: string; inserted: boolean } | undefined
    if (simulationDate) {
      const { data: insertedOpening, error: insertError } = await privilegedClient
        .from('advent_openings')
        .upsert({
          campaign_id: campaign.id,
          day_number: day,
          subject_profile_id: subject.profileId,
          opened_by_auth_user_id: subject.account.authUserId,
        }, { onConflict: 'campaign_id,day_number,subject_profile_id', ignoreDuplicates: true })
        .select('id, opened_at')
        .maybeSingle()
      if (insertError) {
        console.error('Unable to record simulated Advent opening:', insertError)
        return noStoreJson({ error: 'Impossibile registrare l’apertura della card.' }, 500)
      }

      if (insertedOpening) {
        opening = { opening_id: insertedOpening.id, opened_at: insertedOpening.opened_at, inserted: true }
      } else {
        const { data: existingOpening, error: readError } = await privilegedClient
          .from('advent_openings')
          .select('id, opened_at')
          .eq('campaign_id', campaign.id)
          .eq('day_number', day)
          .eq('subject_profile_id', subject.profileId)
          .maybeSingle()
        if (readError) {
          console.error('Unable to load simulated Advent opening:', readError)
          return noStoreJson({ error: 'Impossibile confermare l’apertura della card.' }, 500)
        }
        if (existingOpening) {
          opening = { opening_id: existingOpening.id, opened_at: existingOpening.opened_at, inserted: false }
        }
      }
    } else {
      const { data: openingRows, error: openingError } = await privilegedClient.rpc('record_advent_opening', {
        p_campaign_id: campaign.id,
        p_day_number: day,
        p_subject_profile_id: subject.profileId,
        p_opened_by_auth_user_id: subject.account.authUserId,
      })
      if (openingError) {
        if (openingError.code === '42501' || openingError.code === 'P0001' || openingError.code === '23514') {
          return noStoreJson({ error: 'Questa casella non è più disponibile. Aggiorna il calendario.' }, 409)
        }
        console.error('Unable to record Advent opening:', openingError)
        return noStoreJson({ error: 'Impossibile registrare l’apertura della card.' }, 500)
      }
      const recordedOpening = openingRows?.[0]
      if (recordedOpening?.opening_id && recordedOpening.opened_at) {
        opening = {
          opening_id: recordedOpening.opening_id,
          opened_at: recordedOpening.opened_at,
          inserted: recordedOpening.inserted,
        }
      }
    }

    if (!opening?.opening_id || !opening.opened_at) {
      console.error('Advent opening recorder returned no opening row')
      return noStoreJson({ error: 'Impossibile confermare l’apertura della card.' }, 500)
    }

    const { data: signedImage, error: signedImageError } = await privilegedClient.storage
      .from('advent-cards')
      .createSignedUrl(card.storage_path, 300)
    if (signedImageError || !signedImage?.signedUrl) {
      console.error('Unable to sign Advent card image:', signedImageError)
      return noStoreJson({ error: 'Apertura registrata, ma immagine non disponibile. Riprova tra poco.' }, 503)
    }

    return noStoreJson({
      day,
      imageUrl: signedImage.signedUrl,
      imageAlt: card.alt_text || `Card del giorno ${day} del calendario dell’Avvento CSRoma`,
      openedAt: opening.opened_at,
      alreadyOpened: opening.inserted === false,
      expiresIn: 300,
    })
  } catch (error) {
    if (error instanceof AccountContextError) return noStoreJson({ error: error.message }, error.status)
    console.error('Advent opening failed:', error)
    return noStoreJson({ error: 'Impossibile aprire questa card.' }, 500)
  }
}
