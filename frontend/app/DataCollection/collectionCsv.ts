export function collectionColumns(rows: ReadonlyArray<Record<string, unknown>>): string[] {
  const columns = new Set<string>()
  for (const row of rows) {
    for (const key of Object.keys(row)) columns.add(key)
  }
  return [...columns]
}

export function collectionCell(value: unknown): string {
  if (value == null) return ""
  return typeof value === "object" ? JSON.stringify(value) : String(value)
}

function csvField(value: unknown): string {
  const field = collectionCell(value)
  return field === "" || /[",\r\n]|^ | $/.test(field) ? '"' + field.replace(/"/g, '""') + '"' : field
}

export function collectionCsv(rows: ReadonlyArray<Record<string, unknown>>): string {
  if (!rows.length) return ""
  const columns = collectionColumns(rows)
  return [
    columns.map(csvField).join(","),
    ...rows.map(row => columns.map(column => csvField(row[column])).join(",")),
  ].join("\r\n")
}
