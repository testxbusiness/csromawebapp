export const ADVENT_TEAM_CODES = ['PVA1', 'PVA2', 'PVA1-2627', 'PVA2-2627'] as const

export type AdventTeamCode = typeof ADVENT_TEAM_CODES[number]

export function isAdventTeamCode(value: string): value is AdventTeamCode {
  return (ADVENT_TEAM_CODES as readonly string[]).includes(value)
}

/** Existing local bucket assets use lowercase legacy folders; let seasonal teams reuse them. */
export function getAdventStorageFolders(code: AdventTeamCode): string[] {
  const legacyCode = code.startsWith('PVA1') ? 'pva1' : 'pva2'
  return Array.from(new Set([code, code.toLowerCase(), ...(code.endsWith('-2627') ? [legacyCode] : [])]))
}

export function isAdventStoragePathForTeam(code: AdventTeamCode, path: string): boolean {
  const folders = getAdventStorageFolders(code).map(escapeRegExp).join('|')
  return new RegExp(`^(?:${folders})/2026/(?:0?[1-9]|1[0-9]|2[0-4])\\.(?:png|jpe?g|webp)$`, 'i').test(path)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
