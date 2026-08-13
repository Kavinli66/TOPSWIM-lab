<script setup lang="ts">
import { Camera, Cpu, Download, FileJson, FileOutput, ScanLine, Square, Trash2, Upload, Video } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import {
  auditState,
  apiBase,
  authenticatedApiFetch,
  backendAdminUrl,
  flushAuditQueue,
  recordInput as persistInput,
} from '../lib/audit'
import { setExpressReport } from '../lib/expressReport'
import {
  cycleSummary,
  detectFreestyleEvents,
  type ScanPoseFrame,
} from '../lib/freestyleAutoAnnotator'
import { evaluateMetric, type MeasurementFacts } from '../lib/metricGates'
import {
  filterDefinitions,
  loadEventRegistry,
  loadMetricRegistry,
  type EventDefinition,
  type MetricDefinition,
} from '../lib/ontology'

type Domain = 'performance' | 'technique'
type QueueTaskContext = {
  taskId: string
  athleteGroupId: string
  expectedFilename: string
  split: 'train' | 'validation' | 'test'
  fps: number
  cameraView: 'side' | 'oblique' | 'overhead' | 'underwater_side' | 'unknown'
  distanceM: number
  videoRecordId?: number
  videoUuid?: string
  submissionId?: string
  remoteVideoPath?: string
  secondaryRemoteVideoPath?: string
  secondaryExpectedFilename?: string
  secondaryFps?: number
  secondaryCameraView?: string
  syncMethod?: 'visual_flash' | 'start_signal' | 'manual_event'
}
type Candidate = {
  event_id: string
  representative_frame: number | null
  confidence: number
  status: 'measured' | 'estimated' | 'not_measurable'
  visibility:
    | 'visible'
    | 'partly_occluded'
    | 'splash_obscured'
    | 'underwater_refraction'
    | 'out_of_frame'
  source: 'model' | 'human'
  reason: string | null
}
type PosePoint = {
  x: number | null
  y: number | null
  visibility: string
  confidence: number
  source: 'model' | 'human' | 'derived'
}
type PoseFrame = {
  frame_index: number
  athlete_id: string
  points: Record<string, PosePoint>
}
type ReviewWorkflowStatus =
  | 'not_submitted'
  | 'annotation_complete'
  | 'pending_review'
  | 'reviewed'
type StoredReviewStatus = Exclude<ReviewWorkflowStatus, 'not_submitted'>
type ReviewTransition = {
  status: StoredReviewStatus
  note: string
  created_at: string
}
type PointDragState = {
  pointerId: number
  frameIndex: number
  pointName: string
  before: PosePoint
}
type ReportFrame = {
  id: string
  frameIndex: number
  timestampMs: number
  caption: string
  imageDataUrl: string
  includesOverlay: boolean
  role: 'start_entry' | 'clean_swim' | 'turn' | 'finish_sprint' | 'other'
}

const reportFrameRoleLabels: Record<ReportFrame['role'], string> = {
  start_entry: '出发入水姿态',
  clean_swim: '途中游姿态',
  turn: '到边 / 转身姿态',
  finish_sprint: '最后冲刺姿态',
  other: '其他证据帧',
}

const pointNames: Record<string, string> = {
  head_center: '头部中心',
  shoulder_L: '左肩',
  shoulder_R: '右肩',
  elbow_L: '左肘',
  elbow_R: '右肘',
  wrist_L: '左手腕',
  wrist_R: '右手腕',
  hip_L: '左髋',
  hip_R: '右髋',
  knee_L: '左膝',
  knee_R: '右膝',
  ankle_L: '左踝',
  ankle_R: '右踝',
  shoulder_center: '双肩中心',
  pelvis_center: '骨盆中心',
}

const props = withDefaults(
  defineProps<{
    domain: Domain
    initialPhase?: string
    queueTask?: QueueTaskContext
    localOnly?: boolean
  }>(),
  { initialPhase: 'clean_swim', localOnly: false },
)
const router = useRouter()

const videoElement = ref<HTMLVideoElement>()
const secondaryVideoElement = ref<HTMLVideoElement>()
const canvasElement = ref<HTMLCanvasElement>()
const videoUrl = ref('')
const secondaryVideoUrl = ref('')
const secondaryVideoName = ref('')
const videoName = ref('')
const selectedFile = ref<File>()
const secondarySyncOffsetMs = ref(0)
const secondarySyncVerified = ref(false)
const fps = ref(props.queueTask?.fps ?? 60)
const currentFrame = ref(0)
const phase = ref(props.initialPhase)
const stroke = ref('freestyle')
const cameraView = ref(props.queueTask?.cameraView ?? 'side')
const rotationDegrees = ref<0 | 180>(0)
const calibrated = ref(false)
const events = ref<EventDefinition[]>([])
const metrics = ref<MetricDefinition[]>([])
const candidates = ref<Record<string, Candidate[]>>({})
const originalAiEvents = ref<Candidate[]>([])
const corrections = ref<Record<string, unknown>[]>([])
const poseFrames = ref<PoseFrame[]>([])
const confirmedPoseFrames = ref<number[]>([])
const selectedPointName = ref('')
const poseState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const autoState = ref<'idle' | 'loading' | 'running' | 'ready' | 'cancelled' | 'error'>('idle')
const autoProgress = ref(0)
const analysisStartS = ref(0)
const analysisEndS = ref(0)
const scanFps = ref(10)
const waterline = ref(0.52)
const swimDirection = ref<'left' | 'right'>('right')
const distanceMeters = ref(props.queueTask?.distanceM ?? 0)
const rawScanFrames = ref<ScanPoseFrame[]>([])
const databaseState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const reviewStatus = ref<ReviewWorkflowStatus>('not_submitted')
const reviewTransitions = ref<ReviewTransition[]>([])
const savedTaskId = ref<number>()
const reportFrames = ref<ReportFrame[]>([])
const includePoseOverlay = ref(true)
const reportFrameRole = ref<ReportFrame['role']>(
  props.initialPhase === 'start'
    ? 'start_entry'
    : props.initialPhase === 'finish'
      ? 'finish_sprint'
      : props.initialPhase === 'turn'
        ? 'turn'
        : 'clean_swim',
)
const reportState = ref<'idle' | 'saving' | 'error'>('idle')
const localReportConfirmed = ref(false)
const reportContext = ref({
  athleteName: props.queueTask?.athleteGroupId ?? '',
  reportTitle: props.domain === 'performance' ? '游泳运动表现分析' : '自由泳专项技术分析',
  testProtocol: props.queueTask?.secondaryRemoteVideoPath
    ? '水上双机位：A 计时标点 + B 遮挡复核'
    : '单机位视频复核',
  distanceM: props.queueTask?.distanceM || 25,
  courseType: props.queueTask?.distanceM === 50 ? 'LCM' : 'SCM',
})
const expertReport = ref({
  findingTitle: '专家复核结论',
  summary: '',
  trainingFocus: '',
  trainingTask: '',
  measurableTarget: '',
  retestProtocol: '保持同一机位、距离、帧率和测试条件复测',
  successCriterion: '',
})
let cancelAutoAnalysis = false
let pointDragState: PointDragState | null = null
const message = ref('请选择视频。静态前端只在当前浏览器读取文件，不会自动上传。')
let poseLandmarker: Awaited<ReturnType<typeof createPoseLandmarker>> | undefined
let lastModelTimestamp = 0

function recordInput(payload: Parameters<typeof persistInput>[0]) {
  if (!props.localOnly) persistInput(payload)
}

const availablePhases = computed(() =>
  props.domain === 'performance'
    ? [
        ['start', '出发'],
        ['clean_swim', '途中游'],
        ['turn', '转身'],
        ['finish', '到边'],
      ]
    : [
        ['start', '出发'],
        ['clean_swim', '途中游'],
        ['turn', '转身'],
      ],
)
const filteredEvents = computed(() =>
  filterDefinitions(events.value, props.domain, phase.value, stroke.value),
)
const filteredMetrics = computed(() =>
  filterDefinitions(metrics.value, props.domain, phase.value, stroke.value),
)
const reportMetricDefinitions = computed(() => {
  if (props.domain !== 'performance') return filteredMetrics.value
  const unique = new Map<string, MetricDefinition>()
  availablePhases.value.forEach(([phaseName]) => {
    filterDefinitions(metrics.value, props.domain, phaseName, stroke.value).forEach((metric) =>
      unique.set(metric.metric_id, metric),
    )
  })
  const reportPoseMetricIds = new Set([
    'body_incidence_angle_2d',
    'entry_angle',
    'head_trunk_alignment_2d',
    'arm_trunk_angle_2d',
    'elbow_angle_2d',
    'hip_angle_2d',
    'knee_angle_2d',
  ])
  availablePhases.value.forEach(([phaseName]) => {
    filterDefinitions(metrics.value, 'technique', phaseName, stroke.value)
      .filter((metric) => reportPoseMetricIds.has(metric.metric_id))
      .forEach((metric) => unique.set(metric.metric_id, metric))
  })
  return Array.from(unique.values())
})
const candidateCount = computed(() =>
  Object.values(candidates.value).reduce(
    (sum, entries) =>
      sum + entries.filter((entry) => entry.representative_frame !== null).length,
    0,
  ),
)
const canAutoEventScan = computed(
  () =>
    props.domain === 'technique' &&
    phase.value === 'clean_swim' &&
    stroke.value === 'freestyle' &&
    cameraView.value === 'side',
)
const canPoseSequenceScan = computed(
  () => cameraView.value !== 'unknown' && rotationDegrees.value === 0,
)
const summary = computed(() =>
  cycleSummary(Object.values(candidates.value).flat(), fps.value),
)
const currentPoseFrame = computed(() =>
  poseFrames.value.find((frame) => frame.frame_index === currentFrame.value),
)
const unresolvedCandidateCount = computed(() =>
  Object.values(candidates.value)
    .flat()
    .filter(
      (candidate) =>
        candidate.status === 'estimated' || candidate.reason === '尚未逐帧确认',
    ).length,
)
const annotationQualityReady = computed(
  () => {
    if (unresolvedCandidateCount.value > 0) return false
    if (props.domain === 'technique') {
      return rawScanFrames.value.length > 0 && confirmedPoseFrames.value.length > 0
    }
    return Boolean(videoUrl.value)
  },
)
const canSaveRun = computed(
  () =>
    Boolean(videoUrl.value) &&
    (props.domain === 'performance' || rawScanFrames.value.length > 0),
)
const canGenerateReport = computed(
  () => {
    if (props.localOnly) {
      return (
        Boolean(videoUrl.value) &&
        reportFrames.value.length > 0 &&
        reportContext.value.athleteName.trim().length > 0 &&
        localReportConfirmed.value
      )
    }
    return (
      reviewStatus.value === 'reviewed' &&
      databaseState.value === 'saved' &&
      Boolean(savedTaskId.value) &&
      reportFrames.value.length > 0 &&
      reportContext.value.athleteName.trim().length > 0 &&
      requiredReportRoles.value.every((role) =>
        reportFrames.value.some((frame) => frame.role === role && frame.includesOverlay),
      )
    )
  },
)
const hasSecondaryCamera = computed(() => Boolean(secondaryVideoUrl.value))
const syncMethodLabel = computed(() => {
  const labels = {
    visual_flash: '同步闪光 / 灯板',
    start_signal: '共同起跳信号',
    manual_event: '人工共同事件',
  }
  return props.queueTask?.syncMethod ? labels[props.queueTask.syncMethod] : '未登记'
})
const requiredReportRoles = computed<ReportFrame['role'][]>(() => {
  if (props.domain === 'performance' && reportContext.value.distanceM >= 50) {
    return ['start_entry', 'clean_swim', 'finish_sprint']
  }
  return [
    phase.value === 'start'
      ? 'start_entry'
      : phase.value === 'finish'
        ? 'finish_sprint'
        : phase.value === 'turn'
          ? 'turn'
          : 'clean_swim',
  ]
})
const averagePaceSeconds = computed(() => {
  const duration = analysisEndS.value - analysisStartS.value
  return distanceMeters.value > 0 && duration > 0
    ? (duration / distanceMeters.value) * 100
    : null
})
const averagePaceText = computed(() => {
  const seconds = averagePaceSeconds.value
  if (seconds == null || !Number.isFinite(seconds)) return '不可测量'
  const minutes = Math.floor(seconds / 60)
  const remainder = (seconds % 60).toFixed(1).padStart(4, '0')
  return `${minutes}:${remainder}`
})
const validCycles = computed(() => {
  return summary.value.validCycles
})
const facts = computed<MeasurementFacts>(() => {
  const eventCounts = Object.fromEntries(
    Object.entries(candidates.value).map(([key, value]) => [
      key,
      value.filter((candidate) => candidate.representative_frame !== null).length,
    ]),
  )
  const posePointCounts: Record<string, number> = {}
  poseFrames.value.forEach((frame) =>
    Object.entries(frame.points).forEach(([name, point]) => {
      if (point.visibility === 'visible') {
        posePointCounts[name] = (posePointCounts[name] ?? 0) + 1
      }
    }),
  )
  return {
    cameraView: cameraView.value,
    calibrated: calibrated.value,
    eventCounts,
    posePointCounts,
    visibleKickBeats: (eventCounts['kick.beat'] ?? 0) + (eventCounts['underwater.kick_beat'] ?? 0),
    validCycles: validCycles.value,
    visibleBreaths: eventCounts['breath.peak'] ?? 0,
    repeatedDeviationCycles: 0,
    intervalDistanceM: distanceMeters.value,
    intervalDurationS: Math.max(0, analysisEndS.value - analysisStartS.value),
  }
})

onMounted(async () => {
  try {
    ;[events.value, metrics.value] = await Promise.all([
      loadEventRegistry(),
      loadMetricRegistry(),
    ])
    if (props.domain === 'performance') {
      initializePerformanceCandidates()
    } else {
      resetCandidates()
    }
  } catch (error) {
    message.value = error instanceof Error ? error.message : '本体注册表读取失败'
  }
  if (props.queueTask?.remoteVideoPath) {
    await loadRemoteQueueVideo(props.queueTask.remoteVideoPath, props.queueTask.expectedFilename)
  }
  if (props.queueTask?.secondaryRemoteVideoPath) {
    const base = apiBase()
    if (base) {
      secondaryVideoUrl.value = `${base}/${props.queueTask.secondaryRemoteVideoPath.replace(/^\//, '')}`
    }
  }
  if (!props.localOnly) void flushAuditQueue()
})

watch(phase, resetCandidates)
watch(stroke, () => {
  candidates.value = {}
  if (props.domain === 'performance') initializePerformanceCandidates()
  else resetCandidates()
})
watch(phase, (value) => {
  reportFrameRole.value =
    value === 'start'
      ? 'start_entry'
      : value === 'finish'
        ? 'finish_sprint'
        : value === 'turn'
          ? 'turn'
          : 'clean_swim'
})
watch([phase, stroke, fps, cameraView, calibrated], (value, previous) => {
  const names = ['phase', 'stroke', 'fps', 'camera_view', 'calibrated']
  value.forEach((item, index) => {
    if (item !== previous[index]) {
      recordInput({
        event_type: 'field_changed',
        target_ref: `analysis/${names[index]}`,
        previous_value: previous[index],
        value: item,
        context: { analysis_domain: props.domain },
      })
    }
  })
})
watch(distanceMeters, (value, previous) => {
  if (value === previous) return
  recordInput({
    event_type: 'field_changed',
    target_ref: 'analysis/interval_distance_m',
    previous_value: previous,
    value,
    context: { source: 'user_entered_distance' },
  })
})
watch(currentFrame, () => {
  const video = videoElement.value
  if (video && Math.abs(video.currentTime * fps.value - currentFrame.value) > 0.51) {
    video.currentTime = currentFrame.value / fps.value
  }
  renderCurrentPose()
})

onBeforeUnmount(() => {
  if (videoUrl.value.startsWith('blob:')) URL.revokeObjectURL(videoUrl.value)
  if (secondaryVideoUrl.value.startsWith('blob:')) URL.revokeObjectURL(secondaryVideoUrl.value)
  poseLandmarker?.close()
})

function emptyCandidate(eventId: string): Candidate {
  return {
    event_id: eventId,
    representative_frame: null,
    confidence: 0,
    status: 'not_measurable',
    visibility: 'visible',
    source: 'human',
    reason: '尚未逐帧确认',
  }
}

function resetCandidates() {
  const next: Record<string, Candidate[]> = { ...candidates.value }
  filteredEvents.value.forEach((event) => {
    next[event.event_id] = candidates.value[event.event_id] ?? [emptyCandidate(event.event_id)]
  })
  candidates.value = next
}

function initializePerformanceCandidates() {
  availablePhases.value.forEach(([phaseName]) => {
    filterDefinitions(events.value, props.domain, phaseName, stroke.value).forEach((event) => {
      candidates.value[event.event_id] ??= [emptyCandidate(event.event_id)]
    })
  })
}

function chooseVideo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  loadVideoFile(file)
}

function chooseSecondaryVideo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (secondaryVideoUrl.value.startsWith('blob:')) URL.revokeObjectURL(secondaryVideoUrl.value)
  secondaryVideoUrl.value = URL.createObjectURL(file)
  secondaryVideoName.value = file.name
  secondarySyncOffsetMs.value = 0
  secondarySyncVerified.value = false
  message.value = 'B 机位已在本机载入。请将 A、B 停在同一可见事件后记录偏移。'
}

function loadVideoFile(file: File, source: 'local' | 'public_queue' = 'local') {
  setVideoSource(file.name, URL.createObjectURL(file), file, source)
}

function setVideoSource(
  name: string,
  sourceUrl: string,
  file: File | undefined,
  source: 'local' | 'public_queue',
) {
  selectedFile.value = file
  if (videoUrl.value.startsWith('blob:')) URL.revokeObjectURL(videoUrl.value)
  videoUrl.value = sourceUrl
  videoName.value = name
  currentFrame.value = 0
  poseFrames.value = []
  confirmedPoseFrames.value = []
  selectedPointName.value = ''
  rawScanFrames.value = []
  originalAiEvents.value = []
  autoState.value = 'idle'
  autoProgress.value = 0
  reviewStatus.value = 'not_submitted'
  reviewTransitions.value = []
  savedTaskId.value = undefined
  databaseState.value = 'idle'
  reportFrames.value = []
  reportState.value = 'idle'
  localReportConfirmed.value = false
  const queueMismatch =
    source === 'local' && props.queueTask && name !== props.queueTask.expectedFilename
      ? `队列预期文件为“${props.queueTask.expectedFilename}”，当前选择“${name}”。身份姓名本轮不阻断，但请确认任务对应关系。`
      : ''
  message.value =
    queueMismatch ||
    (source === 'public_queue'
      ? '客户原片已通过受保护接口载入。请先核对元数据，再从报告标注点开始。'
      : '视频已在本机载入。请确认帧率，再逐帧核对标注点。')
  recordInput({
    event_type: source === 'public_queue' ? 'public_queue_video_loaded' : 'video_selected',
    target_ref: 'video/file',
    value: {
      name,
      size: file?.size ?? null,
      mime_type: file?.type ?? 'protected_stream',
      last_modified: file?.lastModified ?? null,
    },
    context: {
      content_not_stored_in_audit_log: true,
      submission_id: props.queueTask?.submissionId ?? null,
    },
  })
}

async function loadRemoteQueueVideo(path: string, filename: string) {
  try {
    const base = apiBase()
    if (!base) throw new Error('尚未配置专业视频接口。')
    setVideoSource(
      filename,
      `${base}/${path.replace(/^\//, '')}`,
      undefined,
      'public_queue',
    )
  } catch (error) {
    message.value = error instanceof Error ? error.message : '客户原片读取失败。'
  }
}

function onVideoMetadata() {
  const video = videoElement.value
  if (!video) return
  analysisStartS.value = 0
  analysisEndS.value = Math.min(video.duration, 120)
  syncFromVideo()
}

function syncFromVideo() {
  if (videoElement.value) {
    currentFrame.value = Math.round(videoElement.value.currentTime * fps.value)
  }
}

function calculateSecondaryOffset() {
  const primary = videoElement.value
  const secondary = secondaryVideoElement.value
  if (!primary || !secondary) return
  secondarySyncOffsetMs.value = Math.round((secondary.currentTime - primary.currentTime) * 1000)
  secondarySyncVerified.value = true
  message.value = `已记录 B−A 同步偏移 ${secondarySyncOffsetMs.value} ms；请在终点共同事件再次核查漂移。`
  recordInput({
    event_type: 'dual_camera_sync_offset_confirmed',
    target_ref: 'review/multi_camera_sync',
    value: {
      definition: 'secondary_time_minus_primary_time',
      offset_ms: secondarySyncOffsetMs.value,
      method: props.queueTask?.syncMethod ?? 'manual_event',
    },
  })
}

function alignSecondaryToPrimary() {
  const primary = videoElement.value
  const secondary = secondaryVideoElement.value
  if (!primary || !secondary) return
  secondary.currentTime = Math.max(
    0,
    Math.min(secondary.duration || Infinity, primary.currentTime + secondarySyncOffsetMs.value / 1000),
  )
}

function stepFrame(delta: number) {
  const video = videoElement.value
  if (!video) return
  video.pause()
  video.currentTime = Math.max(0, video.currentTime + delta / fps.value)
  currentFrame.value = Math.round(video.currentTime * fps.value)
  recordInput({
    event_type: 'frame_stepped',
    target_ref: 'review/current_frame',
    value: currentFrame.value,
    context: { delta },
  })
}

function setCandidateFrame(eventId: string, index: number) {
  const candidate = candidates.value[eventId][index]
  const before = candidate.representative_frame
  candidate.representative_frame = currentFrame.value
  candidate.confidence = 1
  candidate.status = 'measured'
  candidate.source = 'human'
  candidate.reason = null
  corrections.value.push({
    target_ref: `events/${eventId}/${index}/representative_frame`,
    before,
    after: currentFrame.value,
    reason: '用户逐帧确认',
    created_at: new Date().toISOString(),
  })
  recordInput({
    event_type: 'candidate_confirmed',
    target_ref: `events/${eventId}/${index}/representative_frame`,
    previous_value: before,
    value: currentFrame.value,
    context: { analysis_domain: props.domain, phase: phase.value, stroke: stroke.value },
  })
}

function addOccurrence(eventId: string) {
  candidates.value[eventId].push(emptyCandidate(eventId))
  recordInput({
    event_type: 'event_occurrence_added',
    target_ref: `events/${eventId}`,
    value: candidates.value[eventId].length,
  })
}

function markUnavailable(eventId: string, index: number) {
  const candidate = candidates.value[eventId][index]
  const before = { ...candidate }
  candidate.representative_frame = null
  candidate.status = 'not_measurable'
  candidate.reason = '当前画面不可见或采集条件不满足'
  candidate.source = 'human'
  corrections.value.push({
    target_ref: `events/${eventId}/${index}`,
    before,
    after: { ...candidate },
    reason: candidate.reason,
    created_at: new Date().toISOString(),
  })
  recordInput({
    event_type: 'candidate_marked_not_measurable',
    target_ref: `events/${eventId}/${index}`,
    previous_value: before,
    value: { ...candidate },
  })
}

function importCandidates(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result))
      const imported = Array.isArray(parsed) ? parsed : parsed.events
      const importedPoseFrames = Array.isArray(parsed?.pose_frames) ? parsed.pose_frames : []
      if (!Array.isArray(imported) && !importedPoseFrames.length) {
        throw new Error('标注数据文件中没有找到动作事件或关键点候选')
      }
      const accepted: Candidate[] = []
      ;(Array.isArray(imported) ? imported : []).forEach((item) => {
        if (!item?.event_id || !candidates.value[item.event_id]) return
        const candidate: Candidate = {
          event_id: item.event_id,
          representative_frame: Number.isInteger(item.representative_frame)
            ? item.representative_frame
            : null,
          confidence: Number(item.confidence ?? 0),
          status: item.status ?? 'estimated',
          visibility: item.visibility ?? 'visible',
          source: 'model',
          reason: item.reason ?? null,
        }
        candidates.value[item.event_id].push(candidate)
        accepted.push(structuredClone(candidate))
      })
      originalAiEvents.value.push(...accepted)
      const acceptedPoseFrames: PoseFrame[] = (importedPoseFrames as unknown[]).filter(
        (item: unknown): item is PoseFrame =>
          Boolean(
            item &&
              typeof item === 'object' &&
              Number.isInteger((item as PoseFrame).frame_index) &&
              (item as PoseFrame).points &&
              typeof (item as PoseFrame).points === 'object',
          ),
      )
      if (acceptedPoseFrames.length) {
        const importedFrameIndices = new Set(
          acceptedPoseFrames.map((item) => item.frame_index),
        )
        poseFrames.value = [
          ...poseFrames.value.filter((item) => !importedFrameIndices.has(item.frame_index)),
          ...acceptedPoseFrames,
        ].sort((left, right) => left.frame_index - right.frame_index)
        rawScanFrames.value = acceptedPoseFrames.map((item) => ({
          frame_index: item.frame_index,
          timestamp_s: item.frame_index / fps.value,
          points: item.points,
        }))
      }
      if (parsed?.transform?.rotation_degrees_clockwise === 180) {
        rotationDegrees.value = 180
      }
      recordInput({
        event_type: 'ai_candidate_bundle_imported',
        target_ref: 'review/ai_original_candidates',
        value: {
          events: accepted,
          pose_frame_count: acceptedPoseFrames.length,
          source_model: parsed?.source_model ?? null,
          transform: parsed?.transform ?? null,
        },
      })
      renderCurrentPose()
      message.value =
        `已导入 ${accepted.length} 个事件、${acceptedPoseFrames.length} 个关键点候选帧；` +
        '原始模型输出仍独立保留，导入候选必须人工确认。'
    } catch (error) {
      message.value = error instanceof Error ? error.message : '候选文件解析失败'
    }
  }
  reader.readAsText(file)
}

async function createPoseLandmarker() {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const staticBase = import.meta.env.BASE_URL
  const files = await FilesetResolver.forVisionTasks(
    `${staticBase}mediapipe-wasm`,
  )
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: {
      modelAssetPath: `${staticBase}models/pose_landmarker_lite.task`,
    },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.55,
    minPosePresenceConfidence: 0.55,
    minTrackingConfidence: 0.55,
  })
}

async function runPose() {
  const video = videoElement.value
  if (!video || !video.videoWidth) {
    message.value = '请先载入视频并停在需要复核的画面。'
    return
  }
  if (rotationDegrees.value !== 0) {
    message.value = '当前视频需要 180° 旋转；请导入已应用旋转变换的外部模型候选，避免浏览器模型在倒置画面上误判。'
    return
  }
  try {
    poseState.value = 'loading'
    poseLandmarker ??= await createPoseLandmarker()
    lastModelTimestamp = Math.max(performance.now(), lastModelTimestamp + 1)
    const result = poseLandmarker.detectForVideo(video, lastModelTimestamp)
    const landmarks = result.landmarks[0]
    if (!landmarks) throw new Error('当前帧未检测到单人姿态，请换一帧或人工标记。')
    const frame = toPoseFrame(landmarks, currentFrame.value)
    poseFrames.value = [
      ...poseFrames.value.filter((item) => item.frame_index !== frame.frame_index),
      frame,
    ]
    drawPose(frame)
    poseState.value = 'ready'
    recordInput({
      event_type: 'ai_pose_candidate_created',
      target_ref: `pose_frames/${frame.frame_index}`,
      value: frame,
      context: { model_version: 'mediapipe-pose-landmarker-lite-1.0' },
    })
    message.value = '已生成当前帧二维姿态候选。低可见点没有补造坐标，仍需人工复核。'
  } catch (error) {
    poseState.value = 'error'
    message.value = error instanceof Error ? error.message : '姿态模型运行失败'
  }
}

function stopFullVideoAnalysis() {
  cancelAutoAnalysis = true
}

function seekVideo(video: HTMLVideoElement, timestamp: number) {
  if (Math.abs(video.currentTime - timestamp) < 0.002) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error(`无法解码 ${timestamp.toFixed(2)} 秒附近的视频帧。`))
    }, 5000)
    const cleanup = () => {
      window.clearTimeout(timeout)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
    }
    const onSeeked = () => {
      cleanup()
      resolve()
    }
    const onError = () => {
      cleanup()
      reject(new Error('视频解码失败。'))
    }
    video.addEventListener('seeked', onSeeked, { once: true })
    video.addEventListener('error', onError, { once: true })
    video.currentTime = timestamp
  })
}

async function runFullVideoAnalysis() {
  const video = videoElement.value
  if (!video || !video.videoWidth) {
    message.value = '请先选择并完成载入视频。'
    return
  }
  if (!canPoseSequenceScan.value) {
    message.value = '请选择明确机位后再扫描视频。'
    return
  }

  const start = Math.max(0, analysisStartS.value)
  const end = Math.min(video.duration, analysisEndS.value || video.duration)
  const rate = Math.min(30, Math.max(2, scanFps.value))
  const sampleCount = Math.floor((end - start) * rate) + 1
  if (end <= start) {
    message.value = '分析结束时间必须晚于开始时间。'
    return
  }
  if (sampleCount > 1800) {
    message.value = '浏览器基线单次最多处理 1800 个采样帧，请缩短区间或降低采样率。'
    return
  }

  const previousTime = video.currentTime
  try {
    cancelAutoAnalysis = false
    autoState.value = 'loading'
    autoProgress.value = 0
    video.pause()
    poseLandmarker ??= await createPoseLandmarker()
    autoState.value = 'running'
    message.value = `正在扫描 ${start.toFixed(1)}–${end.toFixed(1)} 秒，共 ${sampleCount} 个采样帧。`

    const scanFrames: ScanPoseFrame[] = []
    const schemaPoseFrames: PoseFrame[] = []
    let missedFrames = 0
    for (let index = 0; index < sampleCount; index += 1) {
      if (cancelAutoAnalysis) {
        autoState.value = 'cancelled'
        message.value = '整段分析已停止；未把不完整结果写入候选。'
        return
      }
      const timestampS = Math.min(end, start + index / rate)
      await seekVideo(video, timestampS)
      lastModelTimestamp = Math.max(performance.now(), lastModelTimestamp + 1)
      const result = poseLandmarker.detectForVideo(video, lastModelTimestamp)
      const landmarks = result.landmarks[0]
      const frameIndex = Math.round(timestampS * fps.value)
      if (landmarks) {
        const poseFrame = toPoseFrame(landmarks, frameIndex)
        schemaPoseFrames.push(poseFrame)
        scanFrames.push({
          frame_index: frameIndex,
          timestamp_s: timestampS,
          points: poseFrame.points,
        })
      } else {
        missedFrames += 1
        scanFrames.push({ frame_index: frameIndex, timestamp_s: timestampS, points: {} })
      }
      autoProgress.value = Math.round(((index + 1) / sampleCount) * 100)
      if (index % 5 === 0) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      }
    }

    const detected = canAutoEventScan.value
      ? detectFreestyleEvents(scanFrames, waterline.value, swimDirection.value)
      : []
    const allowedIds = new Set(filteredEvents.value.map((definition) => definition.event_id))
    const accepted = detected.filter((event) => allowedIds.has(event.event_id))
    const grouped = new Map<string, typeof accepted>()
    accepted.forEach((event) => {
      grouped.set(event.event_id, [...(grouped.get(event.event_id) ?? []), event])
    })
    Object.keys(candidates.value).forEach((eventId) => {
      const confirmedHuman = candidates.value[eventId].filter(
        (item) => item.source === 'human' && item.representative_frame !== null,
      )
      const modelCandidates = (grouped.get(eventId) ?? []) as Candidate[]
      candidates.value[eventId] =
        confirmedHuman.length || modelCandidates.length
          ? [...confirmedHuman, ...modelCandidates]
          : [emptyCandidate(eventId)]
    })
    rawScanFrames.value = scanFrames
    poseFrames.value = schemaPoseFrames
    renderCurrentPose()
    originalAiEvents.value.push(...accepted)
    autoState.value = 'ready'
    message.value =
      props.domain === 'performance'
        ? `比赛区间扫描完成：${schemaPoseFrames.length}/${sampleCount} 帧检测到姿态。` +
          `当前尚未训练比赛事件模型，请在右侧逐项人工标注 ${phase.value === 'start' ? '出发' : phase.value === 'turn' ? '转身' : phase.value === 'finish' ? '到边' : '途中游'}事件。`
        : `自动扫描完成：${schemaPoseFrames.length}/${sampleCount} 帧检测到姿态，` +
          `生成 ${accepted.length} 个事件候选，${missedFrames} 帧无人姿态。所有候选仍需人工确认。`
    recordInput({
      event_type: 'full_video_auto_annotation_completed',
      target_ref: 'inference/full_video',
      value: {
        start_s: start,
        end_s: end,
        sampling_fps: rate,
        pose_frames: schemaPoseFrames.length,
        missing_pose_frames: missedFrames,
        event_candidates: accepted.length,
      },
      context: {
        model_version: 'mediapipe-pose-landmarker-lite-1.0+freestyle-fsm-0.1',
        waterline: waterline.value,
        swim_direction: swimDirection.value,
      },
    })
  } catch (error) {
    autoState.value = 'error'
    message.value = error instanceof Error ? error.message : '整段视频自动分析失败'
  } finally {
    await seekVideo(video, Math.min(previousTime, video.duration)).catch(() => undefined)
    currentFrame.value = Math.round(video.currentTime * fps.value)
  }
}

function toPoseFrame(
  landmarks: Array<{ x: number; y: number; visibility?: number }>,
  frameIndex: number,
): PoseFrame {
  const mapping: Record<string, number> = {
    head_center: 0,
    shoulder_L: 11,
    shoulder_R: 12,
    elbow_L: 13,
    elbow_R: 14,
    wrist_L: 15,
    wrist_R: 16,
    hip_L: 23,
    hip_R: 24,
    knee_L: 25,
    knee_R: 26,
    ankle_L: 27,
    ankle_R: 28,
  }
  const points: Record<string, PosePoint> = {}
  Object.entries(mapping).forEach(([name, index]) => {
    const point = landmarks[index]
    const confidence = point.visibility ?? 0
    points[name] = {
      x: confidence >= 0.5 ? point.x : null,
      y: confidence >= 0.5 ? point.y : null,
      visibility: confidence >= 0.5 ? 'visible' : 'partly_occluded',
      confidence,
      source: 'model',
    }
  })
  const derivedPairs: Array<[string, number, number]> = [
    ['shoulder_center', 11, 12],
    ['pelvis_center', 23, 24],
  ]
  derivedPairs.forEach(([name, leftIndex, rightIndex]) => {
    const left = landmarks[leftIndex]
    const right = landmarks[rightIndex]
    const confidence = Math.min(left.visibility ?? 0, right.visibility ?? 0)
    points[name] = {
      x: confidence >= 0.5 ? (left.x + right.x) / 2 : null,
      y: confidence >= 0.5 ? (left.y + right.y) / 2 : null,
      visibility: confidence >= 0.5 ? 'visible' : 'partly_occluded',
      confidence,
      source: 'model',
    }
  })
  return {
    frame_index: frameIndex,
    athlete_id: props.queueTask?.athleteGroupId ?? 'local-athlete',
    points,
  }
}

function updateDerivedPosePoints(frame: PoseFrame) {
  const pairs: Array<[string, string, string]> = [
    ['shoulder_center', 'shoulder_L', 'shoulder_R'],
    ['pelvis_center', 'hip_L', 'hip_R'],
  ]
  pairs.forEach(([targetName, leftName, rightName]) => {
    const left = frame.points[leftName]
    const right = frame.points[rightName]
    if (
      left?.x == null ||
      left.y == null ||
      right?.x == null ||
      right.y == null
    ) {
      return
    }
    frame.points[targetName] = {
      x: (left.x + right.x) / 2,
      y: (left.y + right.y) / 2,
      visibility: 'visible',
      confidence: Math.min(left.confidence, right.confidence),
      source: left.source === 'human' || right.source === 'human' ? 'human' : 'model',
    }
  })
}

function clearPoseCanvas() {
  const canvas = canvasElement.value
  const context = canvas?.getContext('2d')
  if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height)
}

function renderCurrentPose() {
  const frame = currentPoseFrame.value
  if (frame) drawPose(frame)
  else clearPoseCanvas()
}

function displayedVideoBounds() {
  const video = videoElement.value
  const canvas = canvasElement.value
  if (!video || !canvas || !video.videoWidth || !video.videoHeight) return null
  const rect = canvas.getBoundingClientRect()
  const videoAspect = video.videoWidth / video.videoHeight
  let width = rect.width
  let height = width / videoAspect
  if (height > rect.height) {
    height = rect.height
    width = height * videoAspect
  }
  return {
    left: rect.left + (rect.width - width) / 2,
    top: rect.top + (rect.height - height) / 2,
    width,
    height,
  }
}

function pointerPosition(event: PointerEvent) {
  const bounds = displayedVideoBounds()
  if (!bounds) return null
  const x = (event.clientX - bounds.left) / bounds.width
  const y = (event.clientY - bounds.top) / bounds.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x, y, bounds }
}

function startPointDrag(event: PointerEvent) {
  const frame = currentPoseFrame.value
  const canvas = canvasElement.value
  const position = pointerPosition(event)
  if (!frame || !canvas || !position) return

  let nearestName = ''
  let nearestDistance = Number.POSITIVE_INFINITY
  Object.entries(frame.points).forEach(([name, point]) => {
    if (
      ['shoulder_center', 'pelvis_center'].includes(name) ||
      point.x == null ||
      point.y == null
    ) {
      return
    }
    const dx = (point.x - position.x) * position.bounds.width
    const dy = (point.y - position.y) * position.bounds.height
    const distance = Math.hypot(dx, dy)
    if (distance <= 22 && distance < nearestDistance) {
      nearestName = name
      nearestDistance = distance
    }
  })
  if (!nearestName) {
    message.value = '请按住画面中的青色关键点进行拖动。'
    return
  }

  const pointName = nearestName
  selectedPointName.value = pointName
  pointDragState = {
    pointerId: event.pointerId,
    frameIndex: frame.frame_index,
    pointName,
    before: { ...frame.points[pointName] },
  }
  canvas.setPointerCapture(event.pointerId)
  event.preventDefault()
  drawPose(frame)
}

function movePointDrag(event: PointerEvent) {
  if (!pointDragState || pointDragState.pointerId !== event.pointerId) return
  const frame = poseFrames.value.find(
    (item) => item.frame_index === pointDragState?.frameIndex,
  )
  const position = pointerPosition(event)
  if (!frame || !position) return
  frame.points[pointDragState.pointName] = {
    x: Math.min(1, Math.max(0, position.x)),
    y: Math.min(1, Math.max(0, position.y)),
    visibility: 'visible',
    confidence: 1,
    source: 'human',
  }
  updateDerivedPosePoints(frame)
  drawPose(frame)
  event.preventDefault()
}

function finishPointDrag(event: PointerEvent) {
  if (!pointDragState || pointDragState.pointerId !== event.pointerId) return
  const drag = pointDragState
  const frame = poseFrames.value.find((item) => item.frame_index === drag.frameIndex)
  pointDragState = null
  canvasElement.value?.releasePointerCapture(event.pointerId)
  if (!frame) return
  const after = { ...frame.points[drag.pointName] }
  if (drag.before.x === after.x && drag.before.y === after.y) return

  if (!confirmedPoseFrames.value.includes(frame.frame_index)) {
    confirmedPoseFrames.value.push(frame.frame_index)
  }
  const correction = {
    target_ref: `pose_frames/${frame.frame_index}/points/${drag.pointName}`,
    before: drag.before,
    after,
    reason: '用户拖动关键点',
    created_at: new Date().toISOString(),
  }
  corrections.value.push(correction)
  recordInput({
    event_type: 'pose_point_corrected',
    target_ref: correction.target_ref,
    previous_value: drag.before,
    value: after,
    context: { point_name: drag.pointName, frame_index: frame.frame_index },
  })
  message.value = `已修正第 ${frame.frame_index} 帧的${pointNames[drag.pointName] ?? '关键点'}；模型原始坐标仍单独保留。`
}

function confirmCurrentPoseFrame() {
  const frame = currentPoseFrame.value
  if (!frame) {
    message.value = '当前帧没有姿态候选，请先运行当前帧姿态识别或跳到已有姿态帧。'
    return
  }
  if (!confirmedPoseFrames.value.includes(frame.frame_index)) {
    confirmedPoseFrames.value.push(frame.frame_index)
    confirmedPoseFrames.value.sort((left, right) => left - right)
    recordInput({
      event_type: 'pose_frame_confirmed',
      target_ref: `pose_frames/${frame.frame_index}`,
      value: { confirmed: true },
    })
  }
  message.value = `第 ${frame.frame_index} 帧关键点已人工确认。`
}

function drawPose(frame: PoseFrame) {
  const video = videoElement.value
  const canvas = canvasElement.value
  if (!video || !canvas) return
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  const edges = [
    ['head_center', 'shoulder_center'],
    ['shoulder_L', 'shoulder_R'],
    ['shoulder_center', 'pelvis_center'],
    ['shoulder_L', 'elbow_L'],
    ['elbow_L', 'wrist_L'],
    ['shoulder_R', 'elbow_R'],
    ['elbow_R', 'wrist_R'],
    ['shoulder_L', 'hip_L'],
    ['shoulder_R', 'hip_R'],
    ['hip_L', 'hip_R'],
    ['hip_L', 'knee_L'],
    ['knee_L', 'ankle_L'],
    ['hip_R', 'knee_R'],
    ['knee_R', 'ankle_R'],
  ]
  context.strokeStyle = '#99e8f8'
  context.lineWidth = Math.max(2, canvas.width / 700)
  edges.forEach(([a, b]) => {
    const start = frame.points[a]
    const end = frame.points[b]
    if (
      start?.x == null ||
      start.y == null ||
      end?.x == null ||
      end.y == null
    ) {
      return
    }
    context.beginPath()
    context.moveTo(start.x * canvas.width, start.y * canvas.height)
    context.lineTo(end.x * canvas.width, end.y * canvas.height)
    context.stroke()
  })
  Object.entries(frame.points).forEach(([name, point]) => {
    if (point.x == null || point.y == null) return
    const isSelected = selectedPointName.value === name
    context.fillStyle = isSelected ? '#d8a437' : point.source === 'human' ? '#39c7a2' : '#55cce8'
    context.beginPath()
    context.arc(
      point.x * canvas.width,
      point.y * canvas.height,
      isSelected ? Math.max(7, canvas.width / 180) : Math.max(4, canvas.width / 260),
      0,
      Math.PI * 2,
    )
    context.fill()
    if (isSelected) {
      context.fillStyle = '#ffffff'
      context.font = `${Math.max(12, canvas.width / 85)}px sans-serif`
      context.fillText(
        pointNames[name] ?? name,
        point.x * canvas.width + 12,
        point.y * canvas.height - 12,
      )
    }
  })
}

function measuredEventFrames(eventId: string) {
  return (candidates.value[eventId] ?? [])
    .filter((item) => item.status === 'measured' && item.representative_frame != null)
    .map((item) => item.representative_frame as number)
    .sort((left, right) => left - right)
}

function elapsedBetween(startEvent: string, endEvent: string) {
  const start = measuredEventFrames(startEvent)[0]
  const end = measuredEventFrames(endEvent)[0]
  if (start == null || end == null || end <= start || fps.value <= 0) return null
  return Number(((end - start) / fps.value).toFixed(3))
}

function raceGateSplits() {
  const signal = measuredEventFrames('start.signal_onset')[0]
  if (signal == null) return []
  const gates: Array<[number, string]> = [
    [15, 'start.cross_15m_head'],
    [25, 'race.cross_25m_head'],
    [35, 'race.cross_35m_head'],
    [50, 'race.cross_50m_head'],
  ]
  return gates
    .map(([distance, eventId]) => {
      const frame = measuredEventFrames(eventId)[0]
      if (frame == null || frame <= signal) return null
      return {
        distance_m: distance,
        cumulative_time_s: Number(((frame - signal) / fps.value).toFixed(3)),
        event_id: eventId,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
}

function coefficientOfVariation(values: number[]) {
  if (values.length < 3) return null
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  if (!mean) return null
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Number(((Math.sqrt(variance) / mean) * 100).toFixed(2))
}

function visiblePoint(frame: PoseFrame, name: string) {
  const point = frame.points[name]
  return point?.x != null && point.y != null ? point : null
}

function projectedAngle(
  frame: PoseFrame,
  firstName: string,
  vertexName: string,
  thirdName: string,
) {
  const first = visiblePoint(frame, firstName)
  const vertex = visiblePoint(frame, vertexName)
  const third = visiblePoint(frame, thirdName)
  const video = videoElement.value
  if (!first || !vertex || !third || !video?.videoWidth || !video.videoHeight) return null
  const firstVector = {
    x: (first.x! - vertex.x!) * video.videoWidth,
    y: (first.y! - vertex.y!) * video.videoHeight,
  }
  const thirdVector = {
    x: (third.x! - vertex.x!) * video.videoWidth,
    y: (third.y! - vertex.y!) * video.videoHeight,
  }
  const denominator = Math.hypot(firstVector.x, firstVector.y) * Math.hypot(thirdVector.x, thirdVector.y)
  if (!denominator) return null
  const cosine = Math.max(
    -1,
    Math.min(1, (firstVector.x * thirdVector.x + firstVector.y * thirdVector.y) / denominator),
  )
  return Number(((Math.acos(cosine) * 180) / Math.PI).toFixed(1))
}

function bodyIncidenceAngle(frame: PoseFrame) {
  const shoulder = visiblePoint(frame, 'shoulder_center')
  const pelvis = visiblePoint(frame, 'pelvis_center')
  const video = videoElement.value
  if (!shoulder || !pelvis || !video?.videoWidth || !video.videoHeight) return null
  const dx = (pelvis.x! - shoulder.x!) * video.videoWidth
  const dy = (pelvis.y! - shoulder.y!) * video.videoHeight
  return Number((Math.abs((Math.atan2(dy, dx) * 180) / Math.PI)).toFixed(1))
}

function angleSamples(metricId: string) {
  const samples: Array<Record<string, string | number>> = []
  reportFrames.value.forEach((reportFrame) => {
    if (!confirmedPoseFrames.value.includes(reportFrame.frameIndex)) return
    const pose = poseFrames.value.find((item) => item.frame_index === reportFrame.frameIndex)
    if (!pose) return
    const add = (side: 'L' | 'R' | 'center', degrees: number | null) => {
      if (degrees == null) return
      samples.push({
        frame_index: reportFrame.frameIndex,
        role: reportFrame.role,
        side,
        degrees,
      })
    }
    if (metricId === 'body_incidence_angle_2d') {
      add('center', bodyIncidenceAngle(pose))
    } else if (metricId === 'entry_angle' && reportFrame.role === 'start_entry') {
      add('center', bodyIncidenceAngle(pose))
    } else if (metricId === 'head_trunk_alignment_2d') {
      add('center', projectedAngle(pose, 'head_center', 'shoulder_center', 'pelvis_center'))
    } else if (metricId === 'arm_trunk_angle_2d') {
      add('L', projectedAngle(pose, 'elbow_L', 'shoulder_L', 'hip_L'))
      add('R', projectedAngle(pose, 'elbow_R', 'shoulder_R', 'hip_R'))
    } else if (metricId === 'elbow_angle_2d' || metricId === 'joint_angle') {
      add('L', projectedAngle(pose, 'shoulder_L', 'elbow_L', 'wrist_L'))
      add('R', projectedAngle(pose, 'shoulder_R', 'elbow_R', 'wrist_R'))
    } else if (metricId === 'hip_angle_2d') {
      add('L', projectedAngle(pose, 'shoulder_L', 'hip_L', 'knee_L'))
      add('R', projectedAngle(pose, 'shoulder_R', 'hip_R', 'knee_R'))
    } else if (metricId === 'knee_angle_2d') {
      add('L', projectedAngle(pose, 'hip_L', 'knee_L', 'ankle_L'))
      add('R', projectedAngle(pose, 'hip_R', 'knee_R', 'ankle_R'))
    }
  })
  return samples.length ? { projection_plane: 'image_2d', samples } : null
}

function metricOutput(metric: MetricDefinition) {
  const gate = evaluateMetric(metric, facts.value)
  const intervalDuration = analysisEndS.value - analysisStartS.value
  const strokeLength =
    calibrated.value && distanceMeters.value > 0 && summary.value.validCycles > 0
      ? Number((distanceMeters.value / summary.value.validCycles).toFixed(3))
      : null
  const velocity =
    calibrated.value && distanceMeters.value > 0 && intervalDuration > 0
      ? Number((distanceMeters.value / intervalDuration).toFixed(3))
      : null
  const gates = raceGateSplits()
  const underwaterKickFrames = [
    ...measuredEventFrames('underwater.kick_beat'),
    ...measuredEventFrames('kick.beat'),
  ].sort((left, right) => left - right)
  const underwaterKickDuration =
    underwaterKickFrames.length >= 2
      ? (underwaterKickFrames.at(-1)! - underwaterKickFrames[0]) / fps.value
      : 0
  const splitDurations = gates.map((gate, index) =>
    index === 0
      ? gate.cumulative_time_s
      : Number((gate.cumulative_time_s - gates[index - 1].cumulative_time_s).toFixed(3)),
  )
  const calculatedById: Record<string, unknown> = {
    split_time: gates.length ? gates : null,
    start_15m_time: elapsedBetween('start.signal_onset', 'start.cross_15m_head'),
    race_gate_split_time: gates.length ? gates : null,
    mean_velocity: velocity,
    stroke_rate: summary.value.strokeRate,
    stroke_count: summary.value.validCycles || null,
    stroke_length: strokeLength,
    stroke_index:
      strokeLength != null && velocity != null ? Number((strokeLength * velocity).toFixed(3)) : null,
    cycle_cv: summary.value.cycleCv,
    pacing_cv: coefficientOfVariation(splitDurations),
    breathing_frequency:
      summary.value.validCycles > 0 && (facts.value.visibleBreaths ?? 0) > 0
        ? Number((facts.value.visibleBreaths / summary.value.validCycles).toFixed(2))
        : null,
    underwater_kick_count:
      facts.value.visibleKickBeats > 0 ? facts.value.visibleKickBeats : null,
    underwater_kick_frequency:
      underwaterKickDuration > 0
        ? Number(((underwaterKickFrames.length - 1) / underwaterKickDuration).toFixed(2))
        : null,
    wall_contact_time: elapsedBetween('turn.feet_contact_wall', 'turn.last_contact_wall'),
    turn_5m_in_time: elapsedBetween('turn.cross_5m_in', 'turn.contact_wall'),
    turn_5m_out_time: elapsedBetween('turn.contact_wall', 'turn.cross_5m_out'),
    turn_15m_time: elapsedBetween('turn.cross_5m_in', 'turn.cross_10m_out'),
    finish_5m_time: elapsedBetween('finish.cross_5m_in', 'finish.wall_contact'),
    finish_15m_time: elapsedBetween('finish.cross_15m_in', 'finish.wall_contact'),
    finish_25m_time: elapsedBetween('finish.cross_25m_in', 'finish.wall_contact'),
    body_incidence_angle_2d: angleSamples('body_incidence_angle_2d'),
    entry_angle: angleSamples('entry_angle'),
    head_trunk_alignment_2d: angleSamples('head_trunk_alignment_2d'),
    arm_trunk_angle_2d: angleSamples('arm_trunk_angle_2d'),
    elbow_angle_2d: angleSamples('elbow_angle_2d'),
    hip_angle_2d: angleSamples('hip_angle_2d'),
    knee_angle_2d: angleSamples('knee_angle_2d'),
    joint_angle: angleSamples('joint_angle'),
  }
  const calculated = calculatedById[metric.metric_id] ?? null
  return {
    metric_id: metric.metric_id,
    value: calculated,
    unit: metric.unit,
    status:
      calculated != null
        ? 'estimated'
        : gate.status === 'ready'
          ? 'estimated'
          : 'not_measurable',
    confidence: calculated != null ? 0.6 : 0,
    uncertainty: null,
    evidence_refs:
      calculated != null
        ? ['reviewed_events', 'confirmed_pose_frames', 'user_measurement_context']
        : [],
    reason:
      calculated != null
        ? '由人工复核事件或已确认二维关键点按本体公式派生；角度仅为画面平面投影。'
        : gate.reason,
  }
}

function buildAnnotationPayload(videoId = videoName.value || 'local-video') {
  const video = videoElement.value
  const eventValues = Object.values(candidates.value)
    .flat()
    .map((candidate) => ({
      ...candidate,
      representative_frame: candidate.representative_frame ?? 0,
      timestamp_ms: ((candidate.representative_frame ?? 0) / fps.value) * 1000,
    }))
  const payload = {
    schema_version: '1.1.0',
    video: {
      video_id: videoId,
      fps: fps.value,
      variable_frame_rate: false,
      frame_count: Math.max(1, Math.round((video?.duration ?? 0) * fps.value)),
      width: video?.videoWidth || 1,
      height: video?.videoHeight || 1,
      camera_view: cameraView.value,
      applied_rotation_degrees_clockwise: rotationDegrees.value,
    },
    task: {
      analysis_domain: props.domain,
      phase: phase.value,
      stroke: stroke.value,
      athlete_id: props.queueTask?.athleteGroupId ?? 'local-athlete',
      sex_for_grade_table: 'not_provided',
      event_distance: null,
      official_result_s: null,
    },
    scenes: [],
    events: eventValues,
    pose_frames: poseFrames.value,
    metrics: reportMetricDefinitions.value.map(metricOutput),
    review: {
      state:
        reviewStatus.value === 'reviewed'
          ? 'adjudicated'
          : corrections.value.length ||
              confirmedPoseFrames.value.length ||
              reviewStatus.value !== 'not_submitted'
            ? 'human_reviewed'
            : 'ai_candidate',
      model_version: rawScanFrames.value.length
        ? 'mediapipe-pose-landmarker-lite-1.0+freestyle-fsm-0.1'
        : poseFrames.value.length
          ? 'mediapipe-pose-landmarker-lite-1.0'
        : 'not_run',
      reviewer_id: auditState.username || null,
      corrections: corrections.value,
      confirmed_pose_frame_indices: confirmedPoseFrames.value,
      task_status: reviewStatus.value,
      task_status_history: reviewTransitions.value,
      ai_original_events: originalAiEvents.value,
      full_video_scan: rawScanFrames.value.length
        ? {
            start_s: analysisStartS.value,
            end_s: analysisEndS.value,
            sampling_fps: scanFps.value,
            waterline_y_normalized: waterline.value,
            swim_direction: swimDirection.value,
            user_entered_distance_m: distanceMeters.value || null,
            average_pace_s_per_100m: averagePaceSeconds.value,
            pace_source: averagePaceSeconds.value
              ? 'user_entered_distance_and_selected_time_range'
              : 'not_measurable_without_distance',
          }
        : null,
      multi_camera: hasSecondaryCamera.value
        ? {
            primary_role: 'timing_and_annotation_source',
            secondary_role: 'occlusion_review_and_supplementary_evidence',
            sync_method: props.queueTask?.syncMethod ?? 'manual_event',
            offset_definition: 'secondary_time_minus_primary_time',
            secondary_offset_ms: secondarySyncVerified.value
              ? secondarySyncOffsetMs.value
              : null,
            sync_human_verified: secondarySyncVerified.value,
            is_3d_reconstruction: false,
          }
        : null,
    },
  }
  return payload
}

function exportAnnotation() {
  const payload = buildAnnotationPayload()
  downloadJson(payload, `topswim-${props.domain}-${phase.value}-annotation.json`)
  recordInput({
    event_type: 'annotation_exported',
    target_ref: 'annotation',
    value: {
      event_count: Object.values(candidates.value).flat().length,
      pose_frame_count: poseFrames.value.length,
      correction_count: corrections.value.length,
    },
  })
}

function suggestedFrameCaption() {
  const nearest = Object.values(candidates.value)
    .flat()
    .filter((candidate) => candidate.representative_frame !== null)
    .sort(
      (left, right) =>
        Math.abs((left.representative_frame ?? 0) - currentFrame.value) -
        Math.abs((right.representative_frame ?? 0) - currentFrame.value),
    )[0]
  if (nearest && Math.abs((nearest.representative_frame ?? 0) - currentFrame.value) <= fps.value) {
    const definition = events.value.find((item) => item.event_id === nearest.event_id)
    return definition ? eventDescription(definition) : nearest.event_id
  }
  const phaseLabel = availablePhases.value.find(([value]) => value === phase.value)?.[1] ?? phase.value
  return `${phaseLabel}关键帧`
}

function captureCurrentFrame() {
  const video = videoElement.value
  if (!video || !video.videoWidth || reportFrames.value.length >= 8) {
    message.value = reportFrames.value.length >= 8 ? '单份报告最多选择 8 张关键帧。' : '请先选择并定位视频帧。'
    return
  }
  if (
    !props.localOnly &&
    ['start_entry', 'clean_swim', 'finish_sprint'].includes(reportFrameRole.value) &&
    (!includePoseOverlay.value ||
      !currentPoseFrame.value ||
      !confirmedPoseFrames.value.includes(currentFrame.value))
  ) {
    message.value = `“${reportFrameRoleLabels[reportFrameRole.value]}”必须先识别、人工修正并确认当前帧骨架，再截取到报告。`
    return
  }
  video.pause()
  const width = Math.min(1280, video.videoWidth)
  const height = Math.max(1, Math.round((width / video.videoWidth) * video.videoHeight))
  const output = document.createElement('canvas')
  output.width = width
  output.height = height
  const context = output.getContext('2d')
  if (!context) return
  context.drawImage(video, 0, 0, width, height)
  const overlay = canvasElement.value
  if (includePoseOverlay.value && overlay?.width && currentPoseFrame.value) {
    context.drawImage(overlay, 0, 0, width, height)
  }
  const frame: ReportFrame = {
    id: crypto.randomUUID(),
    frameIndex: currentFrame.value,
    timestampMs: Math.max(0, Math.round(video.currentTime * 1000)),
    caption: suggestedFrameCaption(),
    imageDataUrl: output.toDataURL('image/jpeg', 0.86),
    includesOverlay: includePoseOverlay.value && Boolean(currentPoseFrame.value),
    role: reportFrameRole.value,
  }
  reportFrames.value.push(frame)
  recordInput({
    event_type: 'report_evidence_frame_captured',
    target_ref: `report/evidence/${frame.id}`,
    value: {
      frame_index: frame.frameIndex,
      timestamp_ms: frame.timestampMs,
      caption: frame.caption,
      includes_pose_overlay: frame.includesOverlay,
      role: frame.role,
    },
  })
  message.value = `已截取第 ${frame.frameIndex} 帧并加入报告；可在下方修改图注。`
}

function removeReportFrame(frame: ReportFrame) {
  reportFrames.value = reportFrames.value.filter((item) => item.id !== frame.id)
  recordInput({
    event_type: 'report_evidence_frame_removed',
    target_ref: `report/evidence/${frame.id}`,
    previous_value: { frame_index: frame.frameIndex, timestamp_ms: frame.timestampMs },
    value: null,
  })
}

async function generateProfessionalReport() {
  if (props.localOnly) {
    if (!canGenerateReport.value) {
      message.value = '请填写运动员代号、至少选择一张关键帧，并勾选人工复核确认。'
      return
    }
    const localReport = {
      reportId: crypto.randomUUID(),
      generatedAt: new Date().toISOString(),
      context: { ...reportContext.value },
      expert: { ...expertReport.value },
      annotation: buildAnnotationPayload(),
      evidence: reportFrames.value,
    }
    setExpressReport(localReport)
    await router.push('/express/report')
    return
  }
  if (!canGenerateReport.value || !savedTaskId.value) {
    const missing = requiredReportRoles.value.filter(
      (role) => !reportFrames.value.some((frame) => frame.role === role && frame.includesOverlay),
    )
    message.value = missing.length
      ? `报告仍缺少带已确认骨架的关键帧：${missing.map((role) => reportFrameRoleLabels[role]).join('、')}。`
      : '请先完成专家复核、保存数据库，并至少选择一张报告关键帧。'
    return
  }
  reportState.value = 'saving'
  try {
    const form = new FormData()
    form.append('task_id', String(savedTaskId.value))
    form.append(
      'report_context',
      JSON.stringify({
        athlete_name: reportContext.value.athleteName,
        report_title: reportContext.value.reportTitle,
        test_protocol: reportContext.value.testProtocol,
        distance_m: reportContext.value.distanceM,
        course_type: reportContext.value.courseType,
      }),
    )
    form.append(
      'expert',
      JSON.stringify({
        finding_title: expertReport.value.findingTitle,
        summary: expertReport.value.summary,
        training_focus: expertReport.value.trainingFocus,
        training_task: expertReport.value.trainingTask,
        measurable_target: expertReport.value.measurableTarget,
        retest_protocol: expertReport.value.retestProtocol,
        success_criterion: expertReport.value.successCriterion,
      }),
    )
    form.append(
      'capture_metadata',
      JSON.stringify(
        reportFrames.value.map((frame) => ({
          frame_index: frame.frameIndex,
          timestamp_ms: frame.timestampMs,
          caption: frame.caption,
          includes_pose_overlay: frame.includesOverlay,
          role: frame.role,
        })),
      ),
    )
    for (const [index, frame] of reportFrames.value.entries()) {
      const blob = await (await fetch(frame.imageDataUrl)).blob()
      form.append('frame_images', blob, `evidence-${index + 1}-frame-${frame.frameIndex}.jpg`)
    }
    const response = await authenticatedApiFetch('professional-reports/', {
      method: 'POST',
      body: form,
    })
    const created = await response.json()
    recordInput({
      event_type: 'professional_report_generated',
      target_ref: `professional-reports/${created.report_id}`,
      value: {
        task_id: savedTaskId.value,
        evidence_frame_count: reportFrames.value.length,
        template_version: created.template_version,
      },
    })
    await router.push(`/professional/report/${created.report_id}`)
  } catch (error) {
    reportState.value = 'error'
    message.value = error instanceof Error ? error.message : '报告生成失败。'
  }
}

async function sha256(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function saveRunToDatabase() {
  const file = selectedFile.value
  const video = videoElement.value
  if (!video || !videoUrl.value || (!file && !props.queueTask?.videoRecordId)) {
    message.value = '请先选择视频。'
    return
  }
  if (!rawScanFrames.value.length && props.domain === 'technique') {
    message.value = '请先运行整段视频自动分析，再保存完整推理运行。'
    return
  }

  try {
    databaseState.value = 'saving'
    message.value = '正在保存视频资产、原始预测、标注快照和指标结果……'
    let videoRecord: any
    if (props.queueTask?.videoRecordId) {
      videoRecord = await (
        await authenticatedApiFetch(`videos/${props.queueTask.videoRecordId}/`)
      ).json()
    } else {
      if (!file) throw new Error('本地任务缺少可保存的视频文件。')
      const form = new FormData()
      form.append('file', file)
      form.append('source_hash', await sha256(file))
      form.append('fps', String(fps.value))
      form.append('frame_count', String(Math.max(1, Math.round(video.duration * fps.value))))
      form.append('width', String(video.videoWidth))
      form.append('height', String(video.videoHeight))
      form.append('variable_frame_rate', 'false')
      form.append('camera_view', cameraView.value)
      videoRecord = await (
        await authenticatedApiFetch('videos/', { method: 'POST', body: form })
      ).json()
    }

    const taskRecord = await (
      await authenticatedApiFetch('tasks/', {
        method: 'POST',
        body: JSON.stringify({
          video: videoRecord.id,
          analysis_domain: props.domain,
          phase: phase.value,
          stroke: stroke.value,
          athlete_id: props.queueTask?.athleteGroupId ?? 'local-athlete',
          sex_for_grade_table: 'not_provided',
        }),
      })
    ).json()
    savedTaskId.value = taskRecord.id

    const modelVersion = rawScanFrames.value.length
      ? canAutoEventScan.value
        ? 'mediapipe-pose-landmarker-lite-1.0+freestyle-fsm-0.1'
        : 'mediapipe-pose-landmarker-lite-1.0+manual-performance-events-1.0'
      : 'manual-performance-events-1.0'
    const runRecord = await (
      await authenticatedApiFetch('inference-runs/', {
        method: 'POST',
        body: JSON.stringify({
          task: taskRecord.id,
          model_name: canAutoEventScan.value
            ? 'MediaPipe Pose Landmarker Lite + TOPSWIM freestyle FSM'
            : 'TOPSWIM manual performance event annotation',
          model_version: modelVersion,
          configuration: {
            start_s: analysisStartS.value,
            end_s: analysisEndS.value,
            sampling_fps: scanFps.value,
            waterline_y_normalized: waterline.value,
            swim_direction: swimDirection.value,
          },
          raw_output: {
            pose_sequence: rawScanFrames.value,
            event_candidates: originalAiEvents.value,
          },
          status: 'completed',
        }),
      })
    ).json()

    const payload = buildAnnotationPayload(videoRecord.video_id ?? props.queueTask?.videoUuid)
    const snapshotRecord = await (
      await authenticatedApiFetch('snapshots/', {
        method: 'POST',
        body: JSON.stringify({
          task: taskRecord.id,
          inference_run: runRecord.id,
          source:
            corrections.value.length ||
            confirmedPoseFrames.value.length ||
            reviewStatus.value !== 'not_submitted'
              ? 'human'
              : 'model',
          payload,
        }),
      })
    ).json()

    await Promise.all(
      corrections.value.map((correction) =>
        authenticatedApiFetch('corrections/', {
          method: 'POST',
          body: JSON.stringify({
            snapshot: snapshotRecord.id,
            target_ref: correction.target_ref,
            before: correction.before,
            after: correction.after,
            reason: correction.reason,
            model_version: modelVersion,
          }),
        }),
      ),
    )
    await Promise.all(
      payload.metrics.map((metric) =>
        authenticatedApiFetch('metrics/', {
          method: 'POST',
          body: JSON.stringify({
            snapshot: snapshotRecord.id,
            ...metric,
            formula_version: 'ontology-1.1.0+frontend-gates-0.2',
          }),
        }),
      ),
    )
    for (const transition of reviewTransitions.value) {
      await persistReviewTransition(taskRecord.id, transition)
    }
    if (props.queueTask?.submissionId) {
      await authenticatedApiFetch(
        `professional-submissions/${props.queueTask.submissionId}/status/`,
        {
          method: 'POST',
          body: JSON.stringify({ status: 'in_review', note: `已建立标注任务 #${taskRecord.id}` }),
        },
      )
    }
    databaseState.value = 'saved'
    message.value =
      `已保存：视频 #${videoRecord.id}、任务 #${taskRecord.id}、推理运行 #${runRecord.id}、` +
      `标注快照 #${snapshotRecord.id}。智能系统原始序列不会被后续修正覆盖。`
    recordInput({
      event_type: 'complete_inference_run_saved',
      target_ref: `snapshots/${snapshotRecord.id}`,
      value: {
        video: videoRecord.id,
        task: taskRecord.id,
        inference_run: runRecord.id,
        snapshot: snapshotRecord.id,
      },
    })
  } catch (error) {
    databaseState.value = 'error'
    message.value = error instanceof Error ? error.message : '完整运行保存失败'
  }
}

function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const metricNames: Record<string, string> = {
  split_time: '分段时间',
  start_15m_time: '出发 15 米时间',
  race_gate_split_time: '关键距离节点时间',
  mean_velocity: '平均速度',
  phase_ratio: '阶段时间占比',
  stroke_rate: '划频',
  stroke_count: '划水次数',
  stroke_length: '每周期游进距离',
  stroke_index: '划水效率指数',
  cycle_cv: '周期稳定性',
  pacing_cv: '配速变异系数',
  speed_retention: '速度保持率',
  stroke_length_retention: '划距保持率',
  stroke_rate_change: '划频变化率',
  stroke_index_retention: '划水指数保持率',
  speed_decay: '后程速度下降率',
  sr_sl_coupling: '划频—划距耦合',
  intracycle_velocity_variation: '周期内速度变化',
  left_right_timing_asymmetry: '左右动作时序差',
  breathing_frequency: '呼吸频率',
  joint_angle: '二维关节投影角',
  body_incidence_angle_2d: '身体入射角（二维投影）',
  entry_angle: '入水身体轴角（二维投影）',
  head_trunk_alignment_2d: '头—躯干对齐角（二维投影）',
  arm_trunk_angle_2d: '上臂—躯干角（二维投影）',
  elbow_angle_2d: '肘角（二维投影）',
  hip_angle_2d: '髋角（二维投影）',
  knee_angle_2d: '膝角（二维投影）',
  shoulder_roll: '肩部滚转角',
  hip_roll: '髋部滚转角',
  entry_width: '入水宽度',
  elbow_angle_catch: '抓水肘角',
  risk_movement_exposure: '重复动作暴露提示',
  underwater_kick_count: '水下腿次数',
  underwater_kick_frequency: '水下腿频率',
  breakout_distance: '出水距离',
  entry_distance: '入水距离',
  wall_contact_time: '蹬壁接触时间',
  finish_glide_time: '终点滑行时间',
  turn_5m_in_time: '转身入墙 5 米时间',
  turn_5m_out_time: '转身出墙 5 米时间',
  turn_15m_time: '转身 5 入 + 10 出时间',
  turn_tuck_index: '转身团身指数',
  finish_5m_time: '最后 5 米时间',
  finish_15m_time: '最后 15 米时间',
  finish_25m_time: '最后 25 米时间',
}

function metricName(metric: MetricDefinition) {
  return metricNames[metric.metric_id] ?? '专项分析指标'
}

function eventDescription(definition: EventDefinition) {
  return definition.definition.replaceAll('LED', '发光提示灯')
}

function unitText(unit: string) {
  const units: Record<string, string> = {
    s: '秒',
    'm/s': '米/秒',
    '%': '百分比',
    'cycles/min': '周期/分钟',
    count: '次',
    'm/cycle': '米/周期',
    'm2/s/_cycle': '平方米/秒/周期',
    'breaths/cycle': '次/周期',
    deg: '度',
    flag: '提示',
    Hz: '次/秒',
    shoulder_width: '肩宽倍数',
  }
  return units[unit] ?? unit
}

function formatMetricValue(metric: MetricDefinition) {
  const value = metricOutput(metric).value as any
  if (value == null) return ''
  if (typeof value === 'number') return `${value} ${unitText(metric.unit)}`
  if (Array.isArray(value)) {
    return value
      .map((item) => `${item.distance_m}m ${Number(item.cumulative_time_s).toFixed(3)}秒`)
      .join(' · ')
  }
  if (Array.isArray(value.samples)) {
    return value.samples
      .slice(0, 6)
      .map(
        (sample: any) =>
          `${reportFrameRoleLabels[sample.role as ReportFrame['role']] ?? sample.role} ${sample.side} ${sample.degrees}°`,
      )
      .join(' · ')
  }
  return ''
}

function candidateStatusText(status: Candidate['status']) {
  return {
    measured: '人工确认',
    estimated: '模型估算',
    not_measurable: '不可测量',
  }[status]
}

function reviewStatusText(status: ReviewWorkflowStatus) {
  return {
    not_submitted: '尚未提交',
    annotation_complete: '标注完成',
    pending_review: '待复核',
    reviewed: '已复核',
  }[status]
}

async function persistReviewTransition(taskId: number, transition: ReviewTransition) {
  await authenticatedApiFetch('task-status-transitions/', {
    method: 'POST',
    body: JSON.stringify({
      task: taskId,
      status: transition.status,
      note: transition.note,
    }),
  })
}

async function transitionReviewStatus(nextStatus: StoredReviewStatus) {
  const expected: Record<ReviewWorkflowStatus, StoredReviewStatus | null> = {
    not_submitted: 'annotation_complete',
    annotation_complete: 'pending_review',
    pending_review: 'reviewed',
    reviewed: null,
  }
  if (expected[reviewStatus.value] !== nextStatus) {
    message.value = '请按“标注完成 → 待复核 → 已复核”的顺序推进。'
    return
  }
  if (nextStatus === 'annotation_complete' && !annotationQualityReady.value) {
    message.value =
      props.domain === 'technique'
        ? `暂不能标记完成：还有 ${unresolvedCandidateCount.value} 个动作候选未人工处理，` +
          `已确认关键点帧 ${confirmedPoseFrames.value.length} 个。请处理完候选，并至少确认 1 个关键点帧。`
        : `暂不能标记完成：还有 ${unresolvedCandidateCount.value} 个比赛事件未人工处理。` +
          '运动表现训练数据要求每个适用事件都定位或明确标记为不可测量。'
    return
  }

  const transition: ReviewTransition = {
    status: nextStatus,
    note:
      nextStatus === 'annotation_complete'
        ? '动作事件已逐项处理，关键点帧已人工确认'
        : nextStatus === 'pending_review'
          ? '提交复核'
          : '复核完成',
    created_at: new Date().toISOString(),
  }
  try {
    if (savedTaskId.value) {
      await persistReviewTransition(savedTaskId.value, transition)
    }
    reviewTransitions.value.push(transition)
    reviewStatus.value = nextStatus
    recordInput({
      event_type: 'annotation_status_transitioned',
      target_ref: savedTaskId.value
        ? `tasks/${savedTaskId.value}/status`
        : 'annotation/status',
      value: transition,
    })
    message.value = `任务状态已变为“${reviewStatusText(nextStatus)}”。状态历史采用追加记录，不会覆盖。`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '任务状态保存失败'
  }
}
</script>

<template>
  <div class="analysis-workbench">
    <header class="workbench-title">
      <div>
        <small>专业视频复核工作台 · 标注规范 1.1 版</small>
        <h3>视频读取与报告标注点逐帧核对</h3>
      </div>
      <span>{{ candidateCount }} 个已定位标注点</span>
    </header>

    <div v-if="props.queueTask" class="active-queue-task">
      <div>
        <small>当前复核任务</small>
        <strong>{{ props.queueTask.taskId }}</strong>
      </div>
      <p>{{ props.queueTask.remoteVideoPath ? `受保护原片：${props.queueTask.expectedFilename}` : `请选择硬盘中的 ${props.queueTask.expectedFilename}` }}</p>
      <span>{{ props.queueTask.split }} · {{ props.queueTask.cameraView }} · {{ props.queueTask.distanceM }} 米</span>
      <span v-if="hasSecondaryCamera">双机位 · {{ syncMethodLabel }} · B 机位只作复核</span>
    </div>

    <section v-if="secondaryVideoUrl" class="secondary-camera-review">
      <header>
        <div><small>B 机位辅原片</small><strong>{{ secondaryVideoName || props.queueTask?.secondaryExpectedFilename || '本地辅助视频' }}</strong></div>
        <em>遮挡复核 / 补充证据，不单独决定成绩</em>
      </header>
      <div class="secondary-camera-grid">
        <video
          ref="secondaryVideoElement"
          :src="secondaryVideoUrl"
          controls
          crossorigin="use-credentials"
          playsinline
          preload="metadata"
        />
        <div class="secondary-sync-controls">
          <p><strong>同步定义：</strong>B 时间 − A 时间</p>
          <label>偏移（毫秒）<input v-model.number="secondarySyncOffsetMs" type="number" step="1" /></label>
          <button type="button" @click="calculateSecondaryOffset">用两边当前帧记录偏移</button>
          <button type="button" @click="alignSecondaryToPrimary">把 B 对齐到 A 当前帧</button>
          <span :class="{ verified: secondarySyncVerified }">{{ secondarySyncVerified ? '已人工确认同步' : '尚未确认同步' }}</span>
          <small>先在 A、B 两个播放器分别停到同一次闪光/起跳，再记录偏移；到边后再核查一次。双机位在未标定、未三角化时仍是二维证据。</small>
        </div>
      </div>
    </section>

    <div class="workbench-controls">
      <label class="file-control">
        <Upload :size="18" /><span>选择本地视频</span>
        <input type="file" accept="video/*" @change="chooseVideo" />
      </label>
      <label v-if="props.localOnly" class="file-control secondary-file-control">
        <Upload :size="18" /><span>选择 B 机位（可选）</span>
        <input type="file" accept="video/*" @change="chooseSecondaryVideo" />
      </label>
      <label>阶段
        <select v-model="phase">
          <option v-for="[value, label] in availablePhases" :key="value" :value="value">
            {{ label }}
          </option>
        </select>
      </label>
      <label>泳姿
        <select v-model="stroke">
          <option value="freestyle">自由泳</option>
          <option value="backstroke">仰泳</option>
          <option value="breaststroke">蛙泳</option>
          <option value="butterfly">蝶泳</option>
        </select>
      </label>
      <label>帧率<input v-model.number="fps" type="number" min="1" max="240" /></label>
      <label>机位
        <select v-model="cameraView">
          <option value="side">水面侧拍</option>
          <option value="oblique">看台斜视</option>
          <option value="front">正面</option>
          <option value="overhead">俯视</option>
          <option value="underwater_side">水下侧拍</option>
          <option value="unknown">未知</option>
        </select>
      </label>
      <label>画面方向
        <select v-model.number="rotationDegrees">
          <option :value="0">原方向</option>
          <option :value="180">旋转 180°</option>
        </select>
      </label>
      <label class="check-control">
        <input v-model="calibrated" type="checkbox" />已有物理距离标定
      </label>
    </div>

    <div v-if="!props.localOnly" class="audit-status" :class="{ connected: auditState.authenticated }">
      <span>
        {{ auditState.authenticated ? `数据库审计已连接 · ${auditState.username}` : '数据库审计待登录' }}
      </span>
      <p>
        {{ auditState.pending }} 条待同步
        <template v-if="auditState.lastError"> · {{ auditState.lastError }}</template>
      </p>
      <a v-if="!auditState.authenticated" :href="backendAdminUrl()" target="_blank" rel="noopener">
        登录后台
      </a>
      <button type="button" :disabled="auditState.syncing" @click="flushAuditQueue">
        {{ auditState.syncing ? '同步中' : '检测并同步' }}
      </button>
    </div>

    <section class="auto-annotation-panel" :class="{ unavailable: !canPoseSequenceScan }">
      <header>
        <div>
          <Cpu :size="20" />
          <p>
            <strong>{{ props.domain === 'performance' ? '整段比赛视频时间线扫描' : '整段视频自动预标注' }}</strong>
            <span>
              {{
                props.domain === 'performance'
                  ? props.localOnly
                    ? '本地姿态候选 + 人工比赛事件标点'
                    : '连续姿态基线 + 人工比赛事件标点（训练数据采集）'
                  : '通用人体姿态识别 + 自由泳时序规则（试验版）'
              }}
            </span>
          </p>
        </div>
        <em>
          {{
            canPoseSequenceScan
              ? props.domain === 'performance'
                ? props.localOnly
                  ? '本地运行 · 事件需人工确认'
                  : '可采集比赛训练数据 · 事件需人工确认'
                : canAutoEventScan
                  ? '单人侧拍自由泳 · 可运行'
                  : '可扫描姿态 · 当前阶段事件需人工标注'
              : '请先选择明确机位'
          }}
        </em>
      </header>
      <div class="auto-analysis-controls">
        <label>开始（秒）
          <input v-model.number="analysisStartS" type="number" min="0" step="0.1" />
        </label>
        <label>结束（秒）
          <input v-model.number="analysisEndS" type="number" min="0" step="0.1" />
        </label>
        <label>采样率
          <select v-model.number="scanFps">
            <option :value="5">每秒 5 帧 · 快速</option>
            <option :value="10">每秒 10 帧 · 推荐</option>
            <option :value="15">每秒 15 帧 · 精细</option>
            <option :value="30">每秒 30 帧 · 高负载</option>
          </select>
        </label>
        <label>水线高度
          <input v-model.number="waterline" type="range" min="0.2" max="0.8" step="0.01" />
          <small>{{ Math.round(waterline * 100) }}% 画面高度</small>
        </label>
        <label>游进方向
          <select v-model="swimDirection">
            <option value="right">从左向右</option>
            <option value="left">从右向左</option>
          </select>
        </label>
        <label>区间游进距离（米）
          <input v-model.number="distanceMeters" type="number" min="0" step="0.1" placeholder="例如 25" />
          <small>由用户填写，不做视觉猜测</small>
        </label>
        <button
          v-if="autoState !== 'running'"
          type="button"
          :disabled="!canPoseSequenceScan || !videoUrl || autoState === 'loading'"
          @click="runFullVideoAnalysis"
        >
          <Cpu :size="16" />{{
            autoState === 'loading'
              ? '加载模型'
              : props.domain === 'performance'
                ? '扫描所选比赛区间'
                : '自动分析所选区间'
          }}
        </button>
        <button v-else class="stop-analysis" type="button" @click="stopFullVideoAnalysis">
          <Square :size="14" />停止
        </button>
      </div>
      <div class="analysis-progress">
        <span :style="{ width: `${autoProgress}%` }"></span>
      </div>
      <div class="auto-summary">
        <article><small>有效姿态帧</small><strong>{{ poseFrames.length }}</strong><p>保留的姿态候选帧</p></article>
        <article>
          <small>{{ props.domain === 'performance' ? '已定位比赛事件' : '动作事件' }}</small>
          <strong>{{ props.domain === 'performance' ? candidateCount : originalAiEvents.length }}</strong>
          <p>{{ props.domain === 'performance' ? '人工确认的阶段事件' : '智能系统原始候选' }}</p>
        </article>
        <article v-if="props.domain === 'performance'">
          <small>所选区间时间</small>
          <strong>{{ Math.max(0, analysisEndS - analysisStartS).toFixed(1) }}</strong>
          <p>秒</p>
        </article>
        <article v-else><small>有效周期</small><strong>{{ summary.validCycles }}</strong><p>同侧入水间周期</p></article>
        <article v-if="props.domain === 'performance'">
          <small>未处理比赛事件</small>
          <strong>{{ unresolvedCandidateCount }}</strong>
          <p>{{ props.localOnly ? '按报告需要处理' : '完成前必须归零' }}</p>
        </article>
        <article v-else>
          <small>划频</small>
          <strong>{{ summary.strokeRate == null ? '—' : summary.strokeRate.toFixed(1) }}</strong>
          <p>周期/分钟 · 待人工确认</p>
        </article>
        <article v-if="props.domain === 'performance'">
          <small>当前比赛阶段</small>
          <strong>{{ availablePhases.find(([value]) => value === phase)?.[1] ?? '—' }}</strong>
          <p>单独建立训练标签</p>
        </article>
        <article v-else>
          <small>周期变异</small>
          <strong>{{ summary.cycleCv == null ? '—' : `${summary.cycleCv.toFixed(1)}%` }}</strong>
          <p>至少 3 个周期</p>
        </article>
        <article>
          <small>平均配速</small>
          <strong>{{ averagePaceText }}</strong>
          <p>{{ averagePaceSeconds == null ? '填写距离后计算' : '分/100米 · 用户距离' }}</p>
        </article>
      </div>
      <p v-if="props.domain === 'technique'" class="auto-boundary">
        入水由手腕轨迹与人工水线共同提出；抓水、推水结束由身体相对轨迹估算，水面侧拍下会主动降低可信度。平均配速只使用你填写的实际距离和所选时间区间，不会从未标定画面猜测米数。系统不会生成水下腿、真实受力或不可见关节。
      </p>
      <p v-else class="auto-boundary">
        {{ props.localOnly ? '当前页面只在浏览器内存中整理视频时间线、可见姿态和人工确认事件；刷新或关闭后即丢失。' : '当前比赛页面会保存视频时间线、可见姿态和人工确认的出发、途中游、转身或到边事件。' }}多人比赛尚未具备可靠泳道锁定和自动比赛事件模型，因此不会把通用人体检测结果直接当作比赛成绩。
      </p>
      <p class="model-capability-note">
        <strong>当前能力说明：</strong>
        {{
          props.domain === 'performance'
            ? props.localOnly
              ? '竞赛事件模型尚未训练；当前以本地姿态候选和人工标点辅助出报告，所有候选都需要专业人员确认。'
              : '竞赛事件模型尚未训练。当前功能用于积累人工比赛事件、泳池与机位变化数据；未来模型必须增加泳道锁定、运动员跟踪、墙面和距离标定。'
            : '这是未经 TOPSWIM 游泳数据训练的通用人体姿态模型和时序规则，用于跑通标注流程、积累训练数据；它不是最终高精度模型，所有候选都需要人工确认。'
        }}
      </p>
    </section>

    <div class="workbench-main">
      <section class="video-review">
        <div class="video-stage">
          <video
            v-if="videoUrl"
            ref="videoElement"
            :src="videoUrl"
            controls
            crossorigin="use-credentials"
            playsinline
            :style="rotationDegrees === 180 ? { transform: 'rotate(180deg)' } : undefined"
            @loadedmetadata="onVideoMetadata"
            @timeupdate="syncFromVideo"
            @seeked="syncFromVideo"
          />
          <canvas
            ref="canvasElement"
            :class="{ editable: Boolean(currentPoseFrame) }"
            aria-label="可拖动修正的人体关键点画布"
            @pointerdown="startPointDrag"
            @pointermove="movePointDrag"
            @pointerup="finishPointDrag"
            @pointercancel="finishPointDrag"
          ></canvas>
          <div v-if="!videoUrl" class="video-empty">
            <Video :size="34" /><p>选择视频后在此逐帧复核</p>
          </div>
        </div>
        <div class="frame-controls">
          <button type="button" @click="stepFrame(-1)">− 1 帧</button>
          <label>当前帧
            <input
              v-model.number="currentFrame"
              type="number"
              min="0"
              @change="recordInput({ event_type: 'frame_entered', target_ref: 'review/current_frame', value: currentFrame })"
            />
          </label>
          <button type="button" @click="stepFrame(1)">+ 1 帧</button>
          <button
            class="pose-button"
            type="button"
            :disabled="poseState === 'loading'"
            @click="runPose"
          >
            <ScanLine :size="16" />{{ poseState === 'loading' ? '模型加载中' : '当前帧姿态识别' }}
          </button>
          <button class="capture-button" type="button" :disabled="!videoUrl" @click="captureCurrentFrame">
            <Camera :size="16" />截取到报告
          </button>
        </div>
        <div class="pose-edit-toolbar">
          <div>
            <strong>关键点人工修正</strong>
            <p v-if="currentPoseFrame">
              按住青色关键点拖动；绿色表示已人工移动，黄色表示当前选中。
            </p>
            <p v-else>当前帧没有姿态候选，请跳到已有姿态帧或运行当前帧识别。</p>
          </div>
          <span>
            {{ selectedPointName ? `当前选择：${pointNames[selectedPointName] ?? selectedPointName}` : '尚未选择关键点' }}
          </span>
          <button type="button" :disabled="!currentPoseFrame" @click="confirmCurrentPoseFrame">
            确认当前帧关键点
          </button>
          <em>已确认 {{ confirmedPoseFrames.length }} 帧</em>
        </div>
        <p class="workbench-message">{{ message }}</p>
        <div class="ai-import">
          <div>
            <FileJson :size="18" />
            <p><strong>外部智能候选</strong><span>可以导入符合标注规范的数据文件；导入结果仍需人工确认。</span></p>
          </div>
          <label>导入标注数据<input type="file" accept="application/json,.json" @change="importCandidates" /></label>
        </div>
      </section>

      <aside class="candidate-panel">
        <header><strong>报告标注点</strong><small>出发、距离节点、划水、转身与到边</small></header>
        <div class="candidate-list">
          <article v-for="definition in filteredEvents" :key="definition.event_id">
            <div class="candidate-definition">
              <div><strong>{{ eventDescription(definition) }}</strong><p>定位到原视频帧；模型只能提出待复核位置</p></div>
              <button type="button" @click="addOccurrence(definition.event_id)">+ 同类事件</button>
            </div>
            <div
              v-for="(candidate, index) in candidates[definition.event_id]"
              :key="`${definition.event_id}-${index}`"
              class="candidate-occurrence"
            >
              <span>#{{ index + 1 }}</span>
              <strong>
                {{ candidate.representative_frame === null ? '未定位' : `第 ${candidate.representative_frame} 帧` }}
              </strong>
              <em :class="candidate.status">{{ candidateStatusText(candidate.status) }}</em>
              <button type="button" @click="setCandidateFrame(definition.event_id, index)">
                设为当前帧
              </button>
              <button type="button" @click="markUnavailable(definition.event_id, index)">不可测</button>
            </div>
          </article>
        </div>
      </aside>
    </div>

    <section class="report-frame-selector">
      <header>
        <div><strong>报告关键帧</strong><p>{{ props.localOnly ? '可选择原始帧，也可叠加经人工确认的二维骨架；每张图保留帧号与时间戳。' : '出发入水、途中游和最后冲刺必须带人工确认骨架；每张图保留原帧号与时间戳。' }}</p></div>
        <div class="report-frame-controls">
          <label>关键帧角色
            <select v-model="reportFrameRole">
              <option v-for="(label, value) in reportFrameRoleLabels" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <label class="check-control"><input v-model="includePoseOverlay" type="checkbox" />叠加已确认二维骨架</label>
        </div>
      </header>
      <div class="report-role-coverage">
        <span
          v-for="role in requiredReportRoles"
          :key="role"
          :class="{ ready: reportFrames.some((frame) => frame.role === role && frame.includesOverlay) }"
        >{{ reportFrameRoleLabels[role] }}</span>
      </div>
      <div v-if="reportFrames.length" class="report-frame-grid">
        <article v-for="frame in reportFrames" :key="frame.id">
          <img :src="frame.imageDataUrl" :alt="frame.caption" />
          <div><span>第 {{ frame.frameIndex }} 帧 · {{ (frame.timestampMs / 1000).toFixed(3) }} 秒</span><em>{{ frame.includesOverlay ? '含已确认二维骨架' : '原始画面' }}</em></div>
          <select v-model="frame.role" aria-label="关键帧角色"><option v-for="(label, value) in reportFrameRoleLabels" :key="value" :value="value">{{ label }}</option></select>
          <input v-model.trim="frame.caption" maxlength="255" aria-label="关键帧图注" />
          <button type="button" aria-label="移除关键帧" @click="removeReportFrame(frame)"><Trash2 :size="15" />移除</button>
        </article>
      </div>
      <div v-else class="report-frame-empty"><Camera :size="22" /><p>尚未选择报告关键帧。在视频上定位后点击“截取到报告”。</p></div>
      <p class="report-frame-boundary">截取的是当前视频画面；{{ props.localOnly ? '如需叠加骨架，应先人工拖点复核并确认。' : '骨架必须经人工拖点复核并确认。' }}由此计算的角度只表示该机位画面平面内的二维投影，不表述为三维真实关节角或受力。</p>
    </section>

    <section class="metric-gates">
      <header><strong>指标成立条件检查</strong><small>根据统一指标规范生成</small></header>
      <div>
        <article v-for="metric in reportMetricDefinitions" :key="metric.metric_id">
          <div><strong>{{ metricName(metric) }}</strong><span>{{ unitText(metric.unit) }}</span></div>
          <strong :class="evaluateMetric(metric, facts).status">
            {{ evaluateMetric(metric, facts).status === 'ready' ? '依赖就绪' : '不可测量' }}
          </strong>
          <p>{{ evaluateMetric(metric, facts).reason }}</p>
          <em v-if="formatMetricValue(metric)">{{ formatMetricValue(metric) }}</em>
        </article>
      </div>
    </section>

    <section v-if="!props.localOnly" class="review-workflow">
      <header>
        <div>
          <strong>标注与复核状态</strong>
          <p>状态采用追加记录，可以重建完整审核历史。</p>
        </div>
        <span>{{ reviewStatusText(reviewStatus) }}</span>
      </header>
      <div class="review-quality">
        <article>
          <small>未处理报告标注点</small>
          <strong :class="{ ready: unresolvedCandidateCount === 0 }">{{ unresolvedCandidateCount }}</strong>
        </article>
        <article>
          <small>{{ props.domain === 'performance' ? '已确认报告骨架帧' : '已确认关键点帧' }}</small>
          <strong :class="{ ready: props.domain === 'performance' || confirmedPoseFrames.length > 0 }">{{ confirmedPoseFrames.length }}</strong>
        </article>
        <p>
          {{
            props.domain === 'performance'
              ? '标记“标注完成”前，必须处理出发、途中游、转身与到边的全部适用标注点；纯计时任务可以没有骨架，但生成完整报告必须补齐三类已确认骨架关键帧。'
              : '标记“标注完成”前，必须处理全部动作候选并至少确认一个关键点帧。正式训练集还需抽样双人独立复核。'
          }}
        </p>
      </div>
      <div class="review-actions">
        <button
          type="button"
          :disabled="reviewStatus !== 'not_submitted'"
          @click="transitionReviewStatus('annotation_complete')"
        >
          1. 标记标注完成
        </button>
        <button
          type="button"
          :disabled="reviewStatus !== 'annotation_complete'"
          @click="transitionReviewStatus('pending_review')"
        >
          2. 提交待复核
        </button>
        <button
          type="button"
          :disabled="reviewStatus !== 'pending_review'"
          @click="transitionReviewStatus('reviewed')"
        >
          3. 标记已复核
        </button>
      </div>
    </section>

    <section class="professional-report-builder">
      <header>
        <div><small>技术报告模板 · 专家确认内容</small><strong>生成可打印报告</strong><p>结构参考提供的 16:9 技术报告：证据对比、关键发现、改进建议和方法边界。</p></div>
        <span :class="{ ready: canGenerateReport }">{{ canGenerateReport ? '可以生成' : props.localOnly ? '等待完成人工复核' : '等待完成复核与数据库保存' }}</span>
      </header>
      <div class="professional-report-form">
        <label>运动员姓名 / 报告代号<input v-model.trim="reportContext.athleteName" /></label>
        <label>报告标题<input v-model.trim="reportContext.reportTitle" /></label>
        <label>测试协议<input v-model.trim="reportContext.testProtocol" /></label>
        <label>距离（米）<input v-model.number="reportContext.distanceM" type="number" min="1" /></label>
        <label>池型<select v-model="reportContext.courseType"><option value="SCM">25 米池</option><option value="LCM">50 米池</option><option value="SCY">25 码池</option></select></label>
        <label>发现标题<input v-model.trim="expertReport.findingTitle" /></label>
        <label class="wide">专家结论<textarea v-model.trim="expertReport.summary" rows="3" placeholder="只填写可由已复核证据支持的结论；系统不会代替你补造。"></textarea></label>
        <label>优先改进方向<input v-model.trim="expertReport.trainingFocus" /></label>
        <label class="wide">训练任务<textarea v-model.trim="expertReport.trainingTask" rows="2"></textarea></label>
        <label>可测量目标<input v-model.trim="expertReport.measurableTarget" /></label>
        <label>复测协议<input v-model.trim="expertReport.retestProtocol" /></label>
        <label class="wide">成功标准<input v-model.trim="expertReport.successCriterion" /></label>
        <label v-if="props.localOnly" class="wide local-report-confirmation">
          <input v-model="localReportConfirmed" type="checkbox" />
          我已人工核对选入报告的事件、关键帧和文字；模型候选不直接作为最终结论。
        </label>
      </div>
      <footer>
        <p v-if="props.localOnly"><strong>生成门槛：</strong>填写运动员代号、选择至少一张证据帧，并由专业人员确认报告内容。骨架不是必填；未确认骨架不会作为角度证据。</p>
        <p v-else><strong>生成门槛：</strong>任务状态为“已复核”、完整运行已保存、运动员字段非空，并补齐当前报告要求的带已确认骨架关键帧（{{ requiredReportRoles.map((role) => reportFrameRoleLabels[role]).join('、') }}）。</p>
        <button type="button" :disabled="!canGenerateReport || reportState === 'saving'" @click="generateProfessionalReport"><FileOutput :size="17" />{{ reportState === 'saving' ? '正在生成…' : '生成专业报告' }}</button>
      </footer>
    </section>

    <footer class="workbench-export">
      <p>{{ props.localOnly ? '视频、标注和报告只保留在当前浏览器会话；请及时导出PDF，刷新或关闭后不可恢复。' : '导出内容包含智能系统原始候选、用户修正、姿态候选、指标成立条件与标注规范版本。' }}</p>
      <button
        v-if="!props.localOnly"
        class="database-save"
        type="button"
        :disabled="databaseState === 'saving' || !canSaveRun"
        @click="saveRunToDatabase"
      >
        {{ databaseState === 'saving' ? '正在保存' : '保存完整运行到数据库' }}
      </button>
      <button v-if="!props.localOnly" type="button" @click="exportAnnotation">
        <Download :size="17" />导出标注数据
      </button>
    </footer>
  </div>
</template>
