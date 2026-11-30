export function mapAdventBulkFiles<T extends { name: string }>(files: T[]) {
  const mapping = files.map((file) => {
    const match = /^(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$/i.exec(file.name)
    return { file, day: match ? Number(match[1]) : null }
  })
  const invalidNames = mapping.filter((item) => item.day === null).map((item) => item.file.name)
  const dayCounts = new Map<number, number>()
  for (const item of mapping) if (item.day !== null) dayCounts.set(item.day, (dayCounts.get(item.day) ?? 0) + 1)
  const duplicateDays = [...dayCounts.entries()].filter(([, count]) => count > 1).map(([day]) => day).sort((a, b) => a - b)
  const mappedDays = new Set(mapping.flatMap((item) => item.day === null ? [] : [item.day]))
  const missingDays = Array.from({ length: 24 }, (_, index) => index + 1).filter((day) => !mappedDays.has(day))
  return {
    rows: mapping.filter((item): item is { file: T; day: number } => item.day !== null).sort((a, b) => a.day - b.day),
    invalidNames,
    duplicateDays,
    missingDays,
    valid: mapping.length === 24 && invalidNames.length === 0 && duplicateDays.length === 0 && missingDays.length === 0,
  }
}
