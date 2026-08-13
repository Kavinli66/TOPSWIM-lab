export type ExpressReport = {
  reportId: string
  generatedAt: string
  context: Record<string, any>
  expert: Record<string, any>
  annotation: Record<string, any>
  evidence: Array<Record<string, any>>
}

let currentReport: ExpressReport | undefined

export function setExpressReport(report: ExpressReport) {
  currentReport = report
}

export function getExpressReport() {
  return currentReport
}
