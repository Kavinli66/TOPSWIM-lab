export type ExpressEventStatus = 'pending' | 'measured' | 'not_measurable'
export type ExpressEvidenceRole = 'start' | 'entry' | 'breakout' | 'mid_race' | 'final_sprint' | 'finish' | null
export type ExpressPoseStatus = 'not_requested' | 'model' | 'not_detected'

export type ExpressEvent = {
  id: string
  group: string
  label: string
  description: string
  distanceM: number | null
  isCheckpoint: boolean
  status: ExpressEventStatus
  timestampMs: number | null
  includeInReport: boolean
  reportRole: ExpressEvidenceRole
  imageDataUrl: string | null
  poseStatus: ExpressPoseStatus
}

export type ExpressEvidence = {
  id: string
  role: ExpressEvidenceRole
  label: string
  timestampMs: number
  imageDataUrl: string
  poseStatus: ExpressPoseStatus
}

export type ExpressReport = {
  version: 2
  reportId: string
  generatedAt: string
  task: {
    stroke: string
    strokeLabel: string
    distanceM: number
    raceResultS: number
    reactionTimeS: number
    videoName: string
    videoDurationMs: number
  }
  signalTimestampMs: number | null
  events: ExpressEvent[]
  splits: Array<{
    label: string
    startDistanceM: number
    endDistanceM: number
    splitTimeS: number
    cumulativeTimeS: number
    speedMps: number | null
    deltaSpeedMps: number | null
  }>
  swimMetrics: {
    underwaterKickCount: number | null
    sections: Array<{
      key: 'first_50' | 'last_50'
      label: string
      strokeCount: number | null
      durationS: number | null
      secondsPerStroke: number | null
      strokeRateSpm: number | null
      startEventId: string
      endEventId: string
    }>
  }
  evidence: ExpressEvidence[]
  findings: string[]
  expert: {
    conclusion: string
    trainingAdvice: string
  }
}

let currentReport: ExpressReport | Record<string, any> | undefined

export function setExpressReport(report: ExpressReport | Record<string, any>) {
  currentReport = report
}

export function getExpressReport() {
  return currentReport
}
