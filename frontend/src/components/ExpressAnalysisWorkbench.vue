<script setup lang="ts">
import {
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileVideo,
  Flag,
  Gauge,
  RotateCcw,
  ScanLine,
  StepBack,
  StepForward,
  Target,
  Upload,
} from '@lucide/vue'
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { setExpressReport, type ExpressEvidence, type ExpressEvent, type ExpressReport } from '../lib/expressReport'

type Stroke = 'freestyle' | 'backstroke' | 'breaststroke' | 'butterfly'
type Distance = 50 | 100 | 200

const router = useRouter()
const videoElement = ref<HTMLVideoElement>()
const videoInput = ref<HTMLInputElement>()
const stage = ref<'setup' | 'annotate'>('setup')
const videoUrl = ref('')
const videoName = ref('')
const videoDurationMs = ref(0)
const currentTimeMs = ref(0)
const events = ref<ExpressEvent[]>([])
const message = ref('')
const conclusion = ref('')
const trainingAdvice = ref('')
const poseBusyEventId = ref('')
let poseLandmarker: Awaited<ReturnType<typeof createPoseLandmarker>> | undefined
let lastPoseTimestamp = 0

type PosePoint = { x: number; y: number; visibility: number }

const performanceInput = reactive({
  first50StrokeCount: '',
  last50StrokeCount: '',
  underwaterKickCount: '',
})

const form = reactive({
  stroke: 'freestyle' as Stroke,
  distanceM: 50 as Distance,
  raceResult: '',
  reactionTime: '',
})

const strokeOptions: Array<{ value: Stroke; label: string; start: string; entry: string; breakout: string }> = [
  { value: 'freestyle', label: '自由泳', start: '出发脚蹬离跳台', entry: '手指首次入水', breakout: '头部首次稳定出水' },
  { value: 'backstroke', label: '仰泳', start: '出发脚蹬离池壁', entry: '手指首次入水（仰卧）', breakout: '头部首次稳定出水' },
  { value: 'breaststroke', label: '蛙泳', start: '出发脚蹬离跳台', entry: '双手手指首次入水', breakout: '头部首次破水' },
  { value: 'butterfly', label: '蝶泳', start: '出发脚蹬离跳台', entry: '双手手指首次入水', breakout: '头部首次稳定出水' },
]

const selectedStroke = computed(() => strokeOptions.find((item) => item.value === form.stroke) ?? strokeOptions[0])
const measuredCount = computed(() => events.value.filter((event) => event.status === 'measured').length)
const resolvedCount = computed(() => events.value.filter((event) => event.status !== 'pending').length)
const progress = computed(() => events.value.length ? Math.round((resolvedCount.value / events.value.length) * 100) : 0)
const canStart = computed(() => Boolean(videoUrl.value && parseRaceTime(form.raceResult) != null && parsePositiveNumber(form.reactionTime) != null))
const canGenerate = computed(() => measuredCount.value > 0)
const groupedEvents = computed(() => {
  const groups = new Map<string, ExpressEvent[]>()
  for (const event of events.value) {
    const list = groups.get(event.group) ?? []
    list.push(event)
    groups.set(event.group, list)
  }
  return Array.from(groups.entries()).map(([name, items]) => ({ name, items }))
})
const swimMetricPreview = computed(() => buildSwimMetrics())

function previewSection(key: 'first_50' | 'last_50') {
  return swimMetricPreview.value.sections.find((section) => section.key === key)
}

function parsePositiveNumber(value: string) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function parsePositiveCount(value: string) {
  const count = Number(value)
  return Number.isInteger(count) && count > 0 ? count : null
}

function parseNonNegativeCount(value: string) {
  const count = Number(value)
  return Number.isInteger(count) && count >= 0 ? count : null
}

function parseRaceTime(value: string) {
  const normalized = value.trim().replace('：', ':')
  if (!normalized) return null
  if (!normalized.includes(':')) return parsePositiveNumber(normalized)
  const parts = normalized.split(':').map(Number)
  if (parts.length !== 2 || parts.some((item) => !Number.isFinite(item))) return null
  const [minutes, seconds] = parts
  if (minutes < 0 || seconds < 0 || seconds >= 60) return null
  return minutes * 60 + seconds
}

function formatTimestamp(milliseconds?: number | null) {
  if (milliseconds == null) return '未标注'
  const totalSeconds = milliseconds / 1000
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds - minutes * 60
  return minutes ? `${minutes}:${seconds.toFixed(3).padStart(6, '0')}` : `${seconds.toFixed(3)} s`
}

function formatRaceTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds - minutes * 60
  return minutes ? `${minutes}:${remainder.toFixed(2).padStart(5, '0')}` : `${remainder.toFixed(2)} s`
}

function onVideoSelected(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  videoUrl.value = URL.createObjectURL(file)
  videoName.value = file.name
  message.value = ''
}

function onVideoMetadata() {
  const video = videoElement.value
  if (!video) return
  videoDurationMs.value = Math.round(video.duration * 1000)
}

function addStartEvents(target: ExpressEvent[]) {
  const stroke = selectedStroke.value
  target.push(
    makeEvent('start.feet_off', '出发阶段', stroke.start, '出发反应时间的画面依据', 'start', true),
    makeEvent('start.fingertip_entry', '出发阶段', stroke.entry, '手指或双手首次接触水面的画面', 'entry', true),
    makeEvent('start.breakout', '出发阶段', stroke.breakout, '按项目统一使用的出水判定画面', 'breakout', true),
  )
}

function makeEvent(
  id: string,
  group: string,
  label: string,
  description: string,
  reportRole: ExpressEvent['reportRole'] = null,
  includeInReport = false,
  distanceM: number | null = null,
  isCheckpoint = false,
): ExpressEvent {
  return {
    id,
    group,
    label,
    description,
    distanceM,
    isCheckpoint,
    status: 'pending',
    timestampMs: null,
    includeInReport,
    reportRole,
    imageDataUrl: null,
    poseStatus: 'not_requested',
  }
}

function buildEvents() {
  const result: ExpressEvent[] = []
  addStartEvents(result)

  if (form.distanceM === 200) {
    for (let index = 1; index <= 8; index += 1) {
      const distance = index * 25
      const isFinish = distance === 200
      const isTurn = !isFinish && distance % 50 === 0
      result.push(makeEvent(
        `race.${distance}m`,
        `第 ${index} 个 25 米`,
        isFinish ? '200 米到边' : isTurn ? `${distance} 米到边 / 转身` : `${distance} 米节点`,
        isFinish ? '身体规定部位接触终点池壁' : isTurn ? '到边接触池壁的判定画面' : `运动员通过全程 ${distance} 米标志线`,
        isFinish ? 'finish' : distance === 100 ? 'mid_race' : null,
        isFinish || distance === 100,
        distance,
        true,
      ))
      if (distance === 150) {
        result.push(makeEvent(
          'turn.last50_breakout',
          '第 4 个 50 米',
          '150 米转身后破水',
          '最后一个 50 米开始阶段，头部完成转身后首次破水',
          'mid_race',
          true,
          null,
          false,
        ))
      }
    }
    result.splice(result.length - 1, 0, makeEvent(
      'race.final_15m_start',
      '最后 25 米',
      '最后 15 米冲刺起点（185 米）',
      '运动员通过全程 185 米标志线',
      'final_sprint',
      true,
      185,
      false,
    ))
    return result
  }

  const lengthCount = form.distanceM / 50
  for (let length = 0; length < lengthCount; length += 1) {
    const group = lengthCount === 1 ? '50 米全程' : `第 ${length + 1} 个 50 米`
    for (const localDistance of [15, 25, 35, 50]) {
      const distance = length * 50 + localDistance
      const isFinish = distance === form.distanceM
      const isWall = localDistance === 50
      const isFinal15 = distance === form.distanceM - 15
      const isMid = distance === form.distanceM / 2
      let label = `${distance} 米节点`
      if (isFinish) label = `${form.distanceM} 米到边`
      else if (isWall) label = `${distance} 米到边 / 转身`
      else if (isFinal15) label = `最后 15 米冲刺起点（${distance} 米）`
      else if (length > 0) label = `本段 ${localDistance} 米（全程 ${distance} 米）`

      let role: ExpressEvent['reportRole'] = null
      if (isFinish) role = 'finish'
      else if (isFinal15) role = 'final_sprint'
      else if (isMid) role = 'mid_race'
      const include = Boolean(role)
      result.push(makeEvent(
        `race.${distance}m`,
        group,
        label,
        isFinish ? '身体规定部位接触终点池壁' : isWall ? '到边接触池壁的判定画面' : `运动员通过全程 ${distance} 米标志线`,
        role,
        include,
        distance,
        true,
      ))
      if (form.distanceM === 100 && distance === 50) {
        result.push(makeEvent(
          'turn.last50_breakout',
          '第 2 个 50 米',
          '50 米转身后破水',
          '最后一个 50 米开始阶段，头部完成转身后首次破水',
          'mid_race',
          true,
          null,
          false,
        ))
      }
    }
  }
  return result
}

function startAnnotation() {
  if (!canStart.value) {
    message.value = '请先选择视频，并填写有效的比赛成绩和出发反应时间。'
    return
  }
  events.value = buildEvents()
  stage.value = 'annotate'
  message.value = `已生成 ${events.value.length} 个标点。请按比赛顺序定位画面。`
  requestAnimationFrame(() => videoElement.value?.load())
}

function resetTask() {
  stage.value = 'setup'
  events.value = []
  conclusion.value = ''
  trainingAdvice.value = ''
  performanceInput.first50StrokeCount = ''
  performanceInput.last50StrokeCount = ''
  performanceInput.underwaterKickCount = ''
  message.value = ''
}

function stepVideo(seconds: number) {
  const video = videoElement.value
  if (!video) return
  video.pause()
  video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + seconds))
}

async function createPoseLandmarker() {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const staticBase = import.meta.env.BASE_URL
  const files = await FilesetResolver.forVisionTasks(`${staticBase}mediapipe-wasm`)
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${staticBase}models/pose_landmarker_lite.task` },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  })
}

function drawPoseOverlay(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: PosePoint[],
) {
  const edges = [
    [0, 11], [0, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
    [27, 29], [29, 31], [28, 30], [30, 32],
  ]
  const isVisible = (point?: PosePoint) => Boolean(point && point.visibility >= 0.45)
  context.save()
  context.strokeStyle = '#78dbe6'
  context.lineWidth = Math.max(2.5, width / 420)
  context.shadowColor = 'rgba(3, 29, 42, 0.72)'
  context.shadowBlur = Math.max(2, width / 500)
  for (const [startIndex, endIndex] of edges) {
    const start = landmarks[startIndex]
    const end = landmarks[endIndex]
    if (!isVisible(start) || !isVisible(end)) continue
    context.beginPath()
    context.moveTo(start.x * width, start.y * height)
    context.lineTo(end.x * width, end.y * height)
    context.stroke()
  }
  context.shadowBlur = 0
  for (const point of landmarks) {
    if (!isVisible(point)) continue
    context.beginPath()
    context.fillStyle = '#d9fbff'
    context.strokeStyle = '#08778a'
    context.lineWidth = Math.max(1.5, width / 800)
    context.arc(point.x * width, point.y * height, Math.max(3.5, width / 230), 0, Math.PI * 2)
    context.fill()
    context.stroke()
  }
  context.restore()
}

async function captureCurrentFrame(includePose = true) {
  const video = videoElement.value
  if (!video?.videoWidth) return null
  const width = Math.min(1200, video.videoWidth)
  const height = Math.round((width / video.videoWidth) * video.videoHeight)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(video, 0, 0, width, height)
  let poseStatus: ExpressEvent['poseStatus'] = includePose ? 'not_detected' : 'not_requested'
  if (includePose) {
    try {
      poseLandmarker ??= await createPoseLandmarker()
      lastPoseTimestamp = Math.max(performance.now(), lastPoseTimestamp + 1)
      const result = poseLandmarker.detectForVideo(video, lastPoseTimestamp)
      const landmarks = result.landmarks[0] as PosePoint[] | undefined
      if (landmarks) {
        drawPoseOverlay(context, width, height, landmarks)
        poseStatus = 'model'
      }
    } catch {
      poseStatus = 'not_detected'
    }
  }
  return { imageDataUrl: canvas.toDataURL('image/jpeg', 0.84), poseStatus }
}

async function markEvent(event: ExpressEvent) {
  const video = videoElement.value
  if (!video) return
  video.pause()
  event.status = 'measured'
  event.timestampMs = Math.round(video.currentTime * 1000)
  event.imageDataUrl = null
  event.poseStatus = event.includeInReport ? 'not_detected' : 'not_requested'
  if (event.includeInReport) {
    poseBusyEventId.value = event.id
    message.value = `已标注“${event.label}”，正在生成二维骨架候选。`
    const capture = await captureCurrentFrame(true)
    event.imageDataUrl = capture?.imageDataUrl ?? null
    event.poseStatus = capture?.poseStatus ?? 'not_detected'
    poseBusyEventId.value = ''
  }
  message.value = `已标注“${event.label}”：${formatTimestamp(event.timestampMs)}。${event.includeInReport ? event.poseStatus === 'model' ? '关键帧已叠加二维骨架候选。' : '关键帧未识别到可靠骨架，已保留原始画面。' : ''}`
}

function setNotMeasurable(event: ExpressEvent) {
  event.status = 'not_measurable'
  event.timestampMs = null
  event.imageDataUrl = null
  event.poseStatus = 'not_requested'
  message.value = `“${event.label}”已记为不可测量，可随时重新标注。`
}

function jumpToEvent(event: ExpressEvent) {
  const video = videoElement.value
  if (!video || event.timestampMs == null) return
  video.pause()
  video.currentTime = event.timestampMs / 1000
}

async function toggleEvidence(event: ExpressEvent) {
  event.includeInReport = !event.includeInReport
  if (!event.includeInReport) {
    event.imageDataUrl = null
    event.poseStatus = 'not_requested'
    return
  }
  if (event.status !== 'measured' || event.timestampMs == null) return
  const video = videoElement.value
  if (!video) return
  video.pause()
  if (Math.abs(video.currentTime * 1000 - event.timestampMs) > 10) {
    await new Promise<void>((resolve) => {
      const done = () => resolve()
      video.addEventListener('seeked', done, { once: true })
      video.currentTime = event.timestampMs! / 1000
    })
  }
  poseBusyEventId.value = event.id
  const capture = await captureCurrentFrame(true)
  event.imageDataUrl = capture?.imageDataUrl ?? null
  event.poseStatus = capture?.poseStatus ?? 'not_detected'
  poseBusyEventId.value = ''
}

function measuredDuration(startEventId: string, endEventId: string) {
  const start = events.value.find((event) => event.id === startEventId && event.status === 'measured')
  const end = events.value.find((event) => event.id === endEventId && event.status === 'measured')
  if (start?.timestampMs == null || end?.timestampMs == null || end.timestampMs <= start.timestampMs) return null
  return (end.timestampMs - start.timestampMs) / 1000
}

function metricSection(
  key: 'first_50' | 'last_50',
  label: string,
  strokeCountValue: string,
  startEventId: string,
  endEventId: string,
): ExpressReport['swimMetrics']['sections'][number] {
  const strokeCount = parsePositiveCount(strokeCountValue)
  const durationS = measuredDuration(startEventId, endEventId)
  return {
    key,
    label,
    strokeCount,
    durationS,
    secondsPerStroke: strokeCount && durationS ? durationS / strokeCount : null,
    strokeRateSpm: strokeCount && durationS ? (strokeCount / durationS) * 60 : null,
    startEventId,
    endEventId,
  }
}

function buildSwimMetrics(): ExpressReport['swimMetrics'] {
  const sections = [metricSection(
    'first_50',
    form.distanceM === 50 ? '50 米全程（破水后至到边）' : '前 50 米（出发破水后至 50 米到边）',
    performanceInput.first50StrokeCount,
    'start.breakout',
    'race.50m',
  )]
  if (form.distanceM > 50) {
    sections.push(metricSection(
      'last_50',
      `最后 50 米（转身破水后至 ${form.distanceM} 米到边）`,
      performanceInput.last50StrokeCount,
      'turn.last50_breakout',
      `race.${form.distanceM}m`,
    ))
  }
  return {
    underwaterKickCount: parseNonNegativeCount(performanceInput.underwaterKickCount),
    sections,
  }
}

function buildSplits(signalMs: number | null): ExpressReport['splits'] {
  if (signalMs == null) return []
  const checkpoints = events.value
    .filter((event) => event.isCheckpoint && event.status === 'measured' && event.timestampMs != null && event.distanceM != null)
    .sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0))
  let previousDistance = 0
  let previousCumulative = 0
  let previousSpeed: number | null = null
  return checkpoints.map((event) => {
    const cumulative = Math.max(0, (event.timestampMs! - signalMs) / 1000)
    const splitTimeS = Math.max(0, cumulative - previousCumulative)
    const splitDistanceM = event.distanceM! - previousDistance
    const speedMps = splitTimeS > 0 ? splitDistanceM / splitTimeS : null
    const split = {
      label: `${previousDistance}-${event.distanceM} 米`,
      startDistanceM: previousDistance,
      endDistanceM: event.distanceM!,
      splitTimeS,
      cumulativeTimeS: cumulative,
      speedMps,
      deltaSpeedMps: speedMps != null && previousSpeed != null ? speedMps - previousSpeed : null,
    }
    previousDistance = event.distanceM!
    previousCumulative = cumulative
    previousSpeed = speedMps
    return split
  })
}

function generateFindings(report: ExpressReport) {
  const findings: string[] = []
  const finish = report.events.find((event) => event.distanceM === report.task.distanceM && event.status === 'measured')
  if (finish?.timestampMs != null && report.signalTimestampMs != null) {
    const videoResult = (finish.timestampMs - report.signalTimestampMs) / 1000
    const delta = videoResult - report.task.raceResultS
    findings.push(`视频标点成绩 ${formatRaceTime(videoResult)}，与录入比赛成绩相差 ${Math.abs(delta).toFixed(2)} 秒。`)
  }
  const speedSplits = report.splits.filter((split) => split.speedMps != null)
  if (speedSplits.length >= 2) {
    const fastest = [...speedSplits].sort((a, b) => b.speedMps! - a.speedMps!)[0]
    const slowest = [...speedSplits].sort((a, b) => a.speedMps! - b.speedMps!)[0]
    findings.push(`已标注分段中，${fastest.label}平均配速最高，${slowest.label}平均配速最低。该比较只描述速度变化，不自动推断技术原因。`)
  }
  const sprintStart = report.events.find((event) => event.reportRole === 'final_sprint' && event.status === 'measured')
  if (sprintStart?.timestampMs != null && finish?.timestampMs != null) {
    findings.push(`最后 15 米标注用时 ${((finish.timestampMs - sprintStart.timestampMs) / 1000).toFixed(2)} 秒。`)
  }
  const measuredStrokeSections = report.swimMetrics.sections.filter((section) => section.strokeRateSpm != null)
  if (measuredStrokeSections.length) {
    findings.push(measuredStrokeSections.map((section) => `${section.label}划水频率 ${section.strokeRateSpm!.toFixed(1)} 次/分钟`).join('；') + '。')
  }
  if (!findings.length) findings.push('当前为部分标注报告，未满足的分段保持为空，不补造数值。')
  return findings
}

async function generateReport() {
  const reactionTimeS = parsePositiveNumber(form.reactionTime)
  const raceResultS = parseRaceTime(form.raceResult)
  if (!canGenerate.value || reactionTimeS == null || raceResultS == null) return
  const feetOff = events.value.find((event) => event.id === 'start.feet_off' && event.status === 'measured')
  const signalTimestampMs = feetOff?.timestampMs != null ? feetOff.timestampMs - reactionTimeS * 1000 : null
  const evidence: ExpressEvidence[] = events.value
    .filter((event) => event.includeInReport && event.imageDataUrl && event.timestampMs != null)
    .map((event) => ({
      id: event.id,
      role: event.reportRole,
      label: event.label,
      timestampMs: event.timestampMs!,
      imageDataUrl: event.imageDataUrl!,
      poseStatus: event.poseStatus,
    }))
  const report: ExpressReport = {
    version: 2,
    reportId: crypto.randomUUID(),
    generatedAt: new Date().toISOString(),
    task: {
      stroke: form.stroke,
      strokeLabel: selectedStroke.value.label,
      distanceM: form.distanceM,
      raceResultS,
      reactionTimeS,
      videoName: videoName.value,
      videoDurationMs: videoDurationMs.value,
    },
    signalTimestampMs,
    events: events.value.map((event) => ({ ...event })),
    splits: buildSplits(signalTimestampMs),
    swimMetrics: buildSwimMetrics(),
    evidence,
    findings: [],
    expert: {
      conclusion: conclusion.value.trim(),
      trainingAdvice: trainingAdvice.value.trim(),
    },
  }
  report.findings = generateFindings(report)
  setExpressReport(report)
  await router.push('/express/report')
}

onBeforeUnmount(() => {
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  poseLandmarker?.close()
})
</script>

<template>
  <section class="express-lab" :class="`is-${stage}`">
    <header class="lab-stage-header">
      <div>
        <p>EXPRESS ANALYSIS WORKBENCH</p>
        <h2>{{ stage === 'setup' ? '建立本次分析任务' : `${selectedStroke.label} ${form.distanceM} 米标点` }}</h2>
      </div>
      <div class="lab-stage-steps" aria-label="当前步骤">
        <span :class="{ active: stage === 'setup', done: stage === 'annotate' }"><b>{{ stage === 'annotate' ? '✓' : '1' }}</b>任务</span>
        <ChevronRight :size="16" />
        <span :class="{ active: stage === 'annotate' }"><b>2</b>标点与报告</span>
      </div>
    </header>

    <div v-if="stage === 'setup'" class="lab-setup-layout">
      <section class="lab-video-upload">
        <input ref="videoInput" type="file" accept="video/*" hidden @change="onVideoSelected" />
        <button type="button" @click="videoInput?.click()">
          <Upload :size="28" />
          <strong>{{ videoName || '选择比赛视频' }}</strong>
          <span>{{ videoName ? '点击可更换视频' : 'MP4、MOV 或浏览器支持的视频格式' }}</span>
        </button>
        <div v-if="videoUrl" class="lab-upload-preview">
          <video :src="videoUrl" muted playsinline preload="metadata" @loadedmetadata="onVideoMetadata" />
          <p><FileVideo :size="16" /><span>{{ videoName }}</span><Check :size="16" /></p>
        </div>
      </section>

      <form class="lab-task-form" @submit.prevent="startAnnotation">
        <fieldset>
          <legend>项目</legend>
          <div class="lab-choice-grid stroke-choices">
            <label v-for="option in strokeOptions" :key="option.value" :class="{ selected: form.stroke === option.value }">
              <input v-model="form.stroke" type="radio" name="stroke" :value="option.value" />
              <span>{{ option.label }}</span>
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>距离</legend>
          <div class="lab-choice-grid distance-choices">
            <label v-for="distance in ([50, 100, 200] as Distance[])" :key="distance" :class="{ selected: form.distanceM === distance }">
              <input v-model="form.distanceM" type="radio" name="distance" :value="distance" />
              <span>{{ distance }} 米</span>
            </label>
          </div>
          <small>{{ form.distanceM === 200 ? '将生成 8 个 25 米节点，并增加最后 15 米冲刺起点。' : form.distanceM === 100 ? '前 50 与后 50 分开，分别标注 15、25、35、50 米。' : '标注 15、25、35、50 米，其中 35 米为最后 15 米冲刺起点。' }}</small>
        </fieldset>
        <div class="lab-number-fields">
          <label>
            <span>比赛成绩</span>
            <input v-model="form.raceResult" inputmode="decimal" placeholder="例如 23.86 或 1:02.35" />
            <small>录入官方或人工确认的最终成绩</small>
          </label>
          <label>
            <span>出发反应时间</span>
            <div class="lab-unit-input"><input v-model="form.reactionTime" inputmode="decimal" placeholder="例如 0.68" /><em>秒</em></div>
            <small>用于由脚蹬离时刻反推发令时刻</small>
          </label>
        </div>
        <button class="lab-primary-action" type="submit" :disabled="!canStart">进入标点系统<ChevronRight :size="18" /></button>
        <p v-if="message" class="lab-form-message"><CircleAlert :size="16" />{{ message }}</p>
      </form>
    </div>

    <div v-else class="lab-annotation-layout">
      <section class="lab-video-station">
        <header>
          <div><FileVideo :size="18" /><span><strong>{{ videoName }}</strong><small>{{ selectedStroke.label }} · {{ form.distanceM }} 米 · 成绩 {{ form.raceResult }} · 反应 {{ form.reactionTime }} 秒</small></span></div>
          <button type="button" @click="resetTask"><RotateCcw :size="15" />修改任务</button>
        </header>
        <video
          ref="videoElement"
          :src="videoUrl"
          controls
          playsinline
          preload="metadata"
          @loadedmetadata="onVideoMetadata"
          @timeupdate="currentTimeMs = Math.round(($event.target as HTMLVideoElement).currentTime * 1000)"
          @seeked="currentTimeMs = Math.round(($event.target as HTMLVideoElement).currentTime * 1000)"
        />
        <div class="lab-video-controls">
          <button type="button" title="后退 0.02 秒" @click="stepVideo(-0.02)"><StepBack :size="17" />0.02 s</button>
          <strong><Clock3 :size="17" />{{ formatTimestamp(currentTimeMs) }}</strong>
          <button type="button" title="前进 0.02 秒" @click="stepVideo(0.02)">0.02 s<StepForward :size="17" /></button>
        </div>
        <p class="lab-video-note">以播放器时间戳为记录依据。0.02 秒按钮只用于精细定位，不宣称等于原视频的一帧。</p>
      </section>

      <aside class="lab-event-panel">
        <header>
          <div><p>ANNOTATION PROGRESS</p><strong>{{ resolvedCount }} / {{ events.length }}</strong></div>
          <span>{{ progress }}%</span>
        </header>
        <div class="lab-progress-track"><i :style="{ width: `${progress}%` }"></i></div>
        <p class="lab-event-instruction">定位到对应画面后点击“标记当前画面”。看不清时选择“不可测量”，不要猜测。</p>
        <div class="lab-event-groups">
          <section v-for="group in groupedEvents" :key="group.name">
            <h3>{{ group.name }}</h3>
            <article v-for="event in group.items" :key="event.id" :class="[`status-${event.status}`]">
              <div class="lab-event-heading">
                <span><Target v-if="event.status === 'pending'" :size="15" /><Check v-else-if="event.status === 'measured'" :size="15" /><CircleAlert v-else :size="15" /></span>
                <div><strong>{{ event.label }}</strong><small>{{ event.description }}</small></div>
                <time>{{ formatTimestamp(event.timestampMs) }}</time>
              </div>
              <div class="lab-event-actions">
                <button type="button" class="mark" :disabled="poseBusyEventId === event.id" @click="markEvent(event)">{{ poseBusyEventId === event.id ? '生成骨架中' : event.status === 'measured' ? '重新标记' : '标记当前画面' }}</button>
                <button v-if="event.status === 'measured'" type="button" @click="jumpToEvent(event)">跳转</button>
                <button type="button" @click="setNotMeasurable(event)">不可测量</button>
                <label><input type="checkbox" :checked="event.includeInReport" @change="toggleEvidence(event)" />加入报告</label>
              </div>
              <p v-if="event.imageDataUrl" class="lab-pose-result" :class="event.poseStatus"><ScanLine :size="13" />{{ event.poseStatus === 'model' ? '二维骨架候选已叠加，报告中标为模型结果' : '未识别到可靠骨架，报告保留原始关键帧' }}</p>
            </article>
          </section>
        </div>
      </aside>

      <section class="lab-data-collection">
        <header><Gauge :size="19" /><div><strong>数据收集</strong><small>人工录入次数，频率由标点时间自动计算。</small></div></header>
        <div class="lab-data-grid">
          <article>
            <label><span>{{ form.distanceM === 50 ? '50 米划水次数' : '前 50 米划水次数' }}</span><div class="lab-unit-input"><input v-model="performanceInput.first50StrokeCount" type="number" min="1" step="1" placeholder="例如 18" /><em>次</em></div></label>
            <dl>
              <div><dt>有效游进时间</dt><dd>{{ previewSection('first_50')?.durationS != null ? `${previewSection('first_50')!.durationS!.toFixed(2)} s` : '待完成破水与到边标点' }}</dd></div>
              <div><dt>划水频率</dt><dd>{{ previewSection('first_50')?.strokeRateSpm != null ? `${previewSection('first_50')!.strokeRateSpm!.toFixed(1)} 次/min` : '待计算' }}</dd></div>
              <div><dt>每次划水用时</dt><dd>{{ previewSection('first_50')?.secondsPerStroke != null ? `${previewSection('first_50')!.secondsPerStroke!.toFixed(3)} s/次` : '待计算' }}</dd></div>
            </dl>
          </article>
          <article v-if="form.distanceM > 50">
            <label><span>最后 50 米划水次数</span><div class="lab-unit-input"><input v-model="performanceInput.last50StrokeCount" type="number" min="1" step="1" placeholder="例如 21" /><em>次</em></div></label>
            <dl>
              <div><dt>有效游进时间</dt><dd>{{ previewSection('last_50')?.durationS != null ? `${previewSection('last_50')!.durationS!.toFixed(2)} s` : '待完成转身破水与到边标点' }}</dd></div>
              <div><dt>划水频率</dt><dd>{{ previewSection('last_50')?.strokeRateSpm != null ? `${previewSection('last_50')!.strokeRateSpm!.toFixed(1)} 次/min` : '待计算' }}</dd></div>
              <div><dt>每次划水用时</dt><dd>{{ previewSection('last_50')?.secondsPerStroke != null ? `${previewSection('last_50')!.secondsPerStroke!.toFixed(3)} s/次` : '待计算' }}</dd></div>
            </dl>
          </article>
          <article class="lab-kick-input">
            <label><span>出发后水下腿次数</span><div class="lab-unit-input"><input v-model="performanceInput.underwaterKickCount" type="number" min="0" step="1" placeholder="例如 6" /><em>次</em></div></label>
            <p>只记录从入水到出发后首次破水之间可见且可确认的腿部动作次数。</p>
          </article>
        </div>
        <p class="lab-formula-note"><strong>计算口径</strong> 划水频率 = 划水次数 ÷（到边时间 - 破水时间）× 60；每次划水用时 =（到边时间 - 破水时间）÷ 划水次数。自由泳和仰泳按单臂完成一次划水记 1 次，蛙泳和蝶泳按一次完整双臂周期记 1 次。</p>
      </section>

      <section class="lab-report-fields">
        <header><Flag :size="18" /><div><strong>报告补充</strong><small>可选。只写专业人员确认的内容，空白不会阻止生成。</small></div></header>
        <label><span>专业结论</span><textarea v-model="conclusion" rows="3" placeholder="例如：前 25 米节奏稳定，后程分段用时增加。技术原因需结合关键帧复核。"></textarea></label>
        <label><span>训练建议</span><textarea v-model="trainingAdvice" rows="3" placeholder="例如：完成 6 × 25 米冲刺节奏练习，记录每次 15 米与 25 米成绩。"></textarea></label>
      </section>

      <footer class="lab-report-action">
        <div>
          <strong>{{ measuredCount }} 个已标注点，{{ events.filter((event) => event.includeInReport && event.imageDataUrl).length }} 张报告关键帧</strong>
          <span>允许生成部分报告；缺失项会明确显示为未标注或不可测量。</span>
        </div>
        <button type="button" :disabled="!canGenerate" @click="generateReport">生成报告预览<ChevronRight :size="18" /></button>
      </footer>
      <p v-if="message" class="lab-live-message" aria-live="polite">{{ message }}</p>
    </div>
  </section>
</template>

<style scoped>
.express-lab {
  overflow: hidden;
  border: 1px solid #b8cbd3;
  color: #173647;
  background: #f4f7f8;
  box-shadow: 0 20px 50px rgba(0, 22, 34, 0.18);
}

button,
input,
textarea {
  font: inherit;
}

button:focus-visible,
input:focus-visible,
textarea:focus-visible,
label:has(input:focus-visible) {
  outline: 3px solid rgba(22, 158, 180, 0.38);
  outline-offset: 2px;
}

.lab-stage-header {
  min-height: 94px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 30px;
  padding: 22px 28px;
  border-bottom: 1px solid #c7d6dc;
  background: #fff;
}

.lab-stage-header p,
.lab-event-panel > header p {
  color: #16879b;
  font: 10px var(--font-mono);
  letter-spacing: 0.12em;
}

.lab-stage-header h2 {
  margin-top: 5px;
  color: #0b3448;
  font-size: 26px;
}

.lab-stage-steps {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #78909b;
  font-size: 12px;
}

.lab-stage-steps span {
  display: flex;
  align-items: center;
  gap: 7px;
}

.lab-stage-steps b {
  width: 25px;
  height: 25px;
  display: grid;
  place-items: center;
  border: 1px solid #b6c8cf;
  border-radius: 50%;
  font-size: 11px;
}

.lab-stage-steps .active,
.lab-stage-steps .done {
  color: #0d687b;
  font-weight: 800;
}

.lab-stage-steps .active b,
.lab-stage-steps .done b {
  border-color: #178da3;
  color: #fff;
  background: #178da3;
}

.lab-setup-layout {
  display: grid;
  grid-template-columns: minmax(360px, 0.9fr) minmax(500px, 1.1fr);
  min-height: 590px;
}

.lab-video-upload {
  display: grid;
  align-content: center;
  gap: 20px;
  padding: 40px;
  border-right: 1px solid #c7d6dc;
  background: #e9eff1;
}

.lab-video-upload > button {
  min-height: 220px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 12px;
  border: 1px dashed #6e9ca9;
  color: #15566a;
  background: rgba(255, 255, 255, 0.68);
  cursor: pointer;
}

.lab-video-upload > button:hover {
  border-style: solid;
  background: #fff;
}

.lab-video-upload > button strong {
  max-width: 420px;
  overflow: hidden;
  font-size: 17px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lab-video-upload > button span {
  color: #6e858e;
  font-size: 11px;
}

.lab-upload-preview {
  padding: 10px;
  border: 1px solid #cad8de;
  background: #fff;
}

.lab-upload-preview video {
  width: 100%;
  max-height: 190px;
  display: block;
  object-fit: cover;
  background: #061922;
}

.lab-upload-preview p {
  min-width: 0;
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  align-items: center;
  padding: 10px 2px 1px;
  color: #236378;
  font-size: 11px;
}

.lab-upload-preview p span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lab-task-form {
  display: grid;
  align-content: center;
  gap: 28px;
  padding: 42px clamp(30px, 5vw, 72px);
  background: #fff;
}

.lab-task-form fieldset {
  padding: 0;
  border: 0;
}

.lab-task-form legend,
.lab-number-fields label > span,
.lab-report-fields label > span {
  margin-bottom: 10px;
  color: #244858;
  font-size: 12px;
  font-weight: 800;
}

.lab-choice-grid {
  display: grid;
  gap: 8px;
}

.stroke-choices { grid-template-columns: repeat(4, 1fr); }
.distance-choices { grid-template-columns: repeat(3, 1fr); }

.lab-choice-grid label {
  position: relative;
  min-height: 48px;
  display: grid;
  place-items: center;
  border: 1px solid #c7d6dc;
  color: #536d78;
  background: #f8fafb;
  cursor: pointer;
}

.lab-choice-grid label.selected {
  border-color: #16879b;
  color: #0d6071;
  background: #e9f6f7;
  box-shadow: inset 0 -3px #16879b;
  font-weight: 800;
}

.lab-choice-grid input {
  position: absolute;
  opacity: 0;
}

.lab-task-form fieldset > small,
.lab-number-fields small {
  display: block;
  margin-top: 9px;
  color: #718791;
  font-size: 10px;
  line-height: 1.5;
}

.lab-number-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.lab-number-fields label {
  display: grid;
}

.lab-number-fields input,
.lab-report-fields textarea {
  width: 100%;
  border: 1px solid #bfcfd5;
  color: #163746;
  background: #fff;
}

.lab-number-fields input {
  height: 48px;
  padding: 0 13px;
}

.lab-unit-input {
  display: grid;
  grid-template-columns: 1fr auto;
  border: 1px solid #bfcfd5;
}

.lab-unit-input input { border: 0; }
.lab-unit-input em { display: grid; place-items: center; padding: 0 14px; color: #6c838d; background: #eef3f5; font-size: 11px; font-style: normal; }

.lab-primary-action,
.lab-report-action button {
  min-height: 50px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  border: 0;
  color: #fff;
  background: #0d6f82;
  font-weight: 800;
  cursor: pointer;
}

.lab-primary-action:disabled,
.lab-report-action button:disabled {
  color: #82969e;
  background: #d8e1e4;
  cursor: not-allowed;
}

.lab-form-message,
.lab-live-message {
  display: flex;
  gap: 7px;
  color: #9a4c3f;
  font-size: 11px;
}

.lab-annotation-layout {
  display: grid;
  grid-template-columns: minmax(420px, 0.9fr) minmax(520px, 1.1fr);
}

.lab-video-station {
  position: sticky;
  top: 0;
  height: max-content;
  padding: 22px;
  color: #dcecf2;
  background: #061b24;
}

.lab-video-station > header,
.lab-video-station > header > div,
.lab-video-station > header span {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lab-video-station > header {
  justify-content: space-between;
  margin-bottom: 16px;
}

.lab-video-station > header span {
  min-width: 0;
  align-items: flex-start;
  flex-direction: column;
  gap: 2px;
}

.lab-video-station > header strong {
  max-width: 320px;
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lab-video-station > header small { color: #7fa2af; font-size: 9px; }
.lab-video-station > header button { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border: 1px solid #28505e; color: #a8c5cf; background: transparent; cursor: pointer; }
.lab-video-station video { width: 100%; display: block; aspect-ratio: 16 / 9; background: #000; }

.lab-video-controls {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  border: 1px solid #214553;
  border-top: 0;
}

.lab-video-controls button,
.lab-video-controls strong {
  min-height: 45px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.lab-video-controls button { border: 0; color: #9ab7c1; background: #0a2631; cursor: pointer; }
.lab-video-controls strong { padding: 0 18px; border-inline: 1px solid #214553; color: #65d1de; font: 12px var(--font-mono); }
.lab-video-note { margin-top: 12px; color: #72919d; font-size: 9px; line-height: 1.6; }

.lab-event-panel { min-width: 0; background: #fff; }
.lab-event-panel > header { display: flex; justify-content: space-between; align-items: end; padding: 22px 26px 12px; }
.lab-event-panel > header strong { display: block; margin-top: 4px; color: #113c4e; font-size: 19px; }
.lab-event-panel > header > span { color: #15879b; font: 18px var(--font-mono); }
.lab-progress-track { height: 4px; margin: 0 26px; overflow: hidden; background: #dce6e9; }
.lab-progress-track i { height: 100%; display: block; background: #1b9aab; transition: width 160ms ease; }
.lab-event-instruction { margin: 15px 26px 5px; color: #6b828c; font-size: 10px; line-height: 1.6; }
.lab-event-groups { max-height: 720px; overflow-y: auto; padding: 10px 26px 28px; }
.lab-event-groups section + section { margin-top: 22px; }
.lab-event-groups h3 { position: sticky; z-index: 2; top: 0; padding: 9px 0; border-bottom: 1px solid #c9d7dc; color: #176578; background: #fff; font-size: 11px; }
.lab-event-groups article { padding: 14px 0; border-bottom: 1px solid #e0e8eb; }
.lab-event-heading { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: start; }
.lab-event-heading > span { width: 25px; height: 25px; display: grid; place-items: center; border: 1px solid #bfcfd5; border-radius: 50%; color: #768e98; }
.status-measured .lab-event-heading > span { border-color: #258b75; color: #fff; background: #258b75; }
.status-not_measurable .lab-event-heading > span { border-color: #af6a5c; color: #af6a5c; }
.lab-event-heading strong { display: block; color: #173d4e; font-size: 12px; }
.lab-event-heading small { display: block; margin-top: 4px; color: #758b94; font-size: 9px; line-height: 1.45; }
.lab-event-heading time { padding-top: 4px; color: #167d91; font: 10px var(--font-mono); }
.lab-event-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0 35px; }
.lab-event-actions button,
.lab-event-actions label { min-height: 29px; display: flex; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid #c5d3d8; color: #5c747e; background: #fff; font-size: 9px; cursor: pointer; }
.lab-event-actions button.mark { border-color: #177f92; color: #116678; background: #edf8f9; font-weight: 800; }
.lab-event-actions button:disabled { color: #789099; background: #e3ecef; cursor: wait; }
.lab-event-actions input { accent-color: #16879b; }

.lab-pose-result {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 9px 0 0 35px;
  color: #257465;
  font-size: 9px;
}

.lab-pose-result.not_detected { color: #9b6257; }

.lab-data-collection {
  grid-column: 1 / -1;
  padding: 26px 28px;
  border-top: 1px solid #c7d6dc;
  background: #fff;
}

.lab-data-collection > header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 18px;
  color: #17677a;
}

.lab-data-collection > header div { display: grid; gap: 4px; }
.lab-data-collection > header small { color: #708690; font-size: 9px; }

.lab-data-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.lab-data-grid article {
  padding: 18px;
  border: 1px solid #cad8dd;
  background: #f7f9fa;
}

.lab-data-grid label > span {
  display: block;
  margin-bottom: 9px;
  color: #244858;
  font-size: 11px;
  font-weight: 800;
}

.lab-data-grid input {
  width: 100%;
  height: 42px;
  padding: 0 11px;
  border: 0;
  color: #173746;
  background: #fff;
}

.lab-data-grid dl {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}

.lab-data-grid dl div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.lab-data-grid dt,
.lab-data-grid dd,
.lab-kick-input p,
.lab-formula-note {
  color: #687f89;
  font-size: 9px;
  line-height: 1.5;
}

.lab-data-grid dd {
  color: #0f6678;
  font-family: var(--font-mono);
  text-align: right;
}

.lab-kick-input p { margin-top: 15px; }

.lab-formula-note {
  margin-top: 14px;
  padding: 11px 13px;
  border-left: 3px solid #178da3;
  background: #edf5f6;
}

.lab-formula-note strong { color: #0d6577; }

.lab-report-fields {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: 0.55fr 1fr 1fr;
  gap: 20px;
  padding: 25px 28px;
  border-top: 1px solid #c7d6dc;
  background: #eef3f5;
}

.lab-report-fields > header { display: flex; gap: 10px; align-items: flex-start; color: #17677a; }
.lab-report-fields > header div { display: grid; gap: 5px; }
.lab-report-fields > header small { color: #708690; font-size: 9px; line-height: 1.5; }
.lab-report-fields label { display: grid; }
.lab-report-fields textarea { resize: vertical; padding: 11px; line-height: 1.55; }

.lab-report-action {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 20px 28px;
  border-top: 1px solid #c7d6dc;
  background: #fff;
}

.lab-report-action > div { display: grid; gap: 5px; }
.lab-report-action strong { color: #163c4d; font-size: 12px; }
.lab-report-action span { color: #70858e; font-size: 9px; }
.lab-report-action button { min-width: 190px; padding: 0 22px; }
.lab-live-message { grid-column: 1 / -1; padding: 10px 28px; border-top: 1px solid #d2dee2; color: #466873; background: #f7fafb; }

@media (max-width: 980px) {
  .lab-setup-layout,
  .lab-annotation-layout { grid-template-columns: 1fr; }
  .lab-video-upload { border-right: 0; border-bottom: 1px solid #c7d6dc; }
  .lab-video-station { position: static; }
  .lab-report-fields { grid-template-columns: 1fr 1fr; }
  .lab-data-grid { grid-template-columns: 1fr 1fr; }
  .lab-kick-input { grid-column: 1 / -1; }
  .lab-report-fields > header { grid-column: 1 / -1; }
}

@media (max-width: 620px) {
  .lab-stage-header,
  .lab-report-action { align-items: flex-start; flex-direction: column; }
  .lab-stage-steps { width: 100%; justify-content: space-between; }
  .lab-setup-layout { min-height: 0; }
  .lab-video-upload,
  .lab-task-form { padding: 24px 18px; }
  .stroke-choices { grid-template-columns: 1fr 1fr; }
  .lab-number-fields,
  .lab-report-fields,
  .lab-data-grid { grid-template-columns: 1fr; }
  .lab-kick-input { grid-column: auto; }
  .lab-report-fields > header { grid-column: auto; }
  .lab-annotation-layout { display: block; }
  .lab-video-station,
  .lab-event-panel > header,
  .lab-event-groups,
  .lab-report-fields,
  .lab-report-action { padding-inline: 16px; }
  .lab-progress-track,
  .lab-event-instruction { margin-inline: 16px; }
  .lab-event-groups { max-height: none; }
  .lab-event-heading { grid-template-columns: auto 1fr; }
  .lab-event-heading time { grid-column: 2; }
  .lab-report-action button { width: 100%; }
}

@media (prefers-reduced-motion: reduce) {
  .lab-progress-track i { transition: none; }
}
</style>
