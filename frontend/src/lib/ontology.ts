export interface EventDefinition {
  event_id: string
  domain: string
  phase: string
  stroke: string
  requirement: string
  definition: string
  preferred_view: string
  required_scene: string
  order_group: string
}

export interface MetricDefinition {
  metric_id: string
  domain: string
  phase: string
  stroke: string
  tier: string
  unit: string
  dependencies: string
  calculation_or_definition: string
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (character === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some((value) => value.length)) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += character
    }
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }

  const [headers = [], ...values] = rows
  return values.map((columns) =>
    Object.fromEntries(
      headers.map((header, index) => [header.replace(/^\uFEFF/, ''), columns[index] ?? '']),
    ),
  )
}

async function loadCsv<T>(filename: string): Promise<T[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}ontology/${filename}`)
  if (!response.ok) throw new Error(`无法读取 ${filename}`)
  return parseCsv(await response.text()) as T[]
}

export const loadEventRegistry = () => loadCsv<EventDefinition>('event_registry.csv')
export const loadMetricRegistry = () => loadCsv<MetricDefinition>('metric_registry.csv')

function includesToken(value: string, expected: string, universal: string[]) {
  const tokens = value.split('|').map((part) => part.trim())
  return tokens.includes(expected) || tokens.some((token) => universal.includes(token))
}

export function filterDefinitions<T extends { domain: string; phase: string; stroke: string }>(
  definitions: T[],
  domain: 'performance' | 'technique',
  phase: string,
  stroke: string,
) {
  return definitions.filter(
    (definition) =>
      includesToken(definition.domain, domain, ['both', 'all']) &&
      includesToken(definition.phase, phase, ['all']) &&
      includesToken(definition.stroke, stroke, ['all']),
  )
}
