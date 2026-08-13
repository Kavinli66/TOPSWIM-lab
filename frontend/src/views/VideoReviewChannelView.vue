<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

type ReviewStatus =
  | 'pending'
  | 'confirmed'
  | 'corrected'
  | 'rejected_reflection'
  | 'not_measurable'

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

type ReviewRecord = {
  record_id: string
  frame_index: number
  previous_status: ReviewStatus
  status: Exclude<ReviewStatus, 'pending'>
  reason: string
  reviewed_at: string
  swim_direction: 'left' | 'right'
  anterior_hand_check: 'passes' | 'fails' | 'uncertain'
}

type CorrectionRecord = {
  correction_id: string
  frame_index: number
  point_name: string
  before: PosePoint
  after: PosePoint
  corrected_at: string
}

type DragState = {
  pointerId: number
  frameIndex: number
  pointName: string
  before: PosePoint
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

const statusLabels: Record<ReviewStatus, string> = {
  pending: '待复核',
  confirmed: '确认真人',
  corrected: '已修正',
  rejected_reflection: '倒影干扰',
  not_measurable: '不可测量',
}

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
] as const

const videoElement = ref<HTMLVideoElement>()
const canvasElement = ref<HTMLCanvasElement>()
const videoUrl = ref('')
const videoName = ref('')
const videoAspectRatio = ref('16 / 9')
const videoDurationSeconds = ref(0)
const videoWidth = ref(0)
const videoHeight = ref(0)
const sourceFilename = ref('')
const reviewerId = ref('')
const fps = ref(60)
const currentFrame = ref(0)
const rotationDegrees = ref<0 | 180>(0)
const swimDirection = ref<'left' | 'right'>('right')
const poseFrames = ref<PoseFrame[]>([])
const sourcePayload = ref<Record<string, unknown> | null>(null)
const reviewHistory = ref<ReviewRecord[]>([])
const correctionHistory = ref<CorrectionRecord[]>([])
const selectedPointName = ref('')
const dragState = ref<DragState | null>(null)
const reviewNote = ref('')
const message = ref('请先载入视频和 AI 候选 JSON。')
const filter = ref<'all' | ReviewStatus>('all')
const clipEndSeconds = ref<number | null>(null)

const candidateFrames = computed(() =>
  [...poseFrames.value].sort((left, right) => left.frame_index - right.frame_index),
)

const latestReviews = computed(() => {
  const records = new Map<number, ReviewRecord>()
  reviewHistory.value.forEach((record) => records.set(record.frame_index, record))
  return records
})

function frameStatus(frameIndex: number): ReviewStatus {
  return latestReviews.value.get(frameIndex)?.status ?? 'pending'
}

const currentPoseFrame = computed(() =>
  candidateFrames.value.find((frame) => frame.frame_index === currentFrame.value),
)

const currentCandidatePosition = computed(() =>
  candidateFrames.value.findIndex((frame) => frame.frame_index === currentFrame.value),
)

const filteredFrames = computed(() =>
  filter.value === 'all'
    ? candidateFrames.value
    : candidateFrames.value.filter((frame) => frameStatus(frame.frame_index) === filter.value),
)

const reviewCounts = computed(() => {
  const counts: Record<ReviewStatus, number> = {
    pending: 0,
    confirmed: 0,
    corrected: 0,
    rejected_reflection: 0,
    not_measurable: 0,
  }
  candidateFrames.value.forEach((frame) => {
    counts[frameStatus(frame.frame_index)] += 1
  })
  return counts
})

const reviewedCount = computed(() => candidateFrames.value.length - reviewCounts.value.pending)
const usableCount = computed(
  () => reviewCounts.value.confirmed + reviewCounts.value.corrected,
)
const reviewProgress = computed(() =>
  candidateFrames.value.length
    ? Math.round((reviewedCount.value / candidateFrames.value.length) * 100)
    : 0,
)

function handPosition(pointName: 'wrist_L' | 'wrist_R') {
  const frame = currentPoseFrame.value
  if (!frame) return 'uncertain' as const
  const wrist = frame.points[pointName]
  const shoulder = frame.points.shoulder_center
  if (wrist?.x == null || shoulder?.x == null) return 'uncertain' as const
  const margin = 0.025
  const isAnterior =
    swimDirection.value === 'right'
      ? wrist.x > shoulder.x + margin
      : wrist.x < shoulder.x - margin
  return isAnterior ? ('anterior' as const) : ('not_anterior' as const)
}

const anteriorCheck = computed<'passes' | 'fails' | 'uncertain'>(() => {
  const checks = [handPosition('wrist_L'), handPosition('wrist_R')]
  if (checks.includes('anterior')) return 'passes'
  if (checks.every((check) => check === 'not_anterior')) return 'fails'
  return 'uncertain'
})

function newId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function deepCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function normalizePoseFrames(value: unknown): PoseFrame[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (item): item is PoseFrame =>
        Boolean(item) &&
        typeof item === 'object' &&
        Number.isFinite((item as PoseFrame).frame_index) &&
        Boolean((item as PoseFrame).points),
    )
    .map((item) => deepCopy(item))
}

async function chooseVideo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  videoUrl.value = URL.createObjectURL(file)
  videoName.value = file.name
  message.value = `已在浏览器本地载入 ${file.name}，视频未上传服务器。`
  await nextTick()
  videoElement.value?.load()
}

async function importReviewJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const payload = JSON.parse(await file.text()) as Record<string, any>
    const frames = normalizePoseFrames(payload.pose_frames ?? payload.annotation?.pose_frames)
    if (!frames.length) throw new Error('文件中没有 pose_frames')

    sourcePayload.value = deepCopy(payload)
    sourceFilename.value = file.name
    poseFrames.value = frames
    const review = payload.review ?? {}
    reviewHistory.value = Array.isArray(review.pose_frame_review_history)
      ? deepCopy(review.pose_frame_review_history)
      : []
    correctionHistory.value = Array.isArray(review.pose_point_correction_history)
      ? deepCopy(review.pose_point_correction_history)
      : Array.isArray(review.corrections)
        ? review.corrections
            .filter((item: any) => Number.isFinite(item.frame_index) && item.point_name)
            .map((item: any) => ({
              correction_id: item.correction_id ?? newId('correction_imported'),
              frame_index: item.frame_index,
              point_name: item.point_name,
              before: item.before ?? item.previous_value,
              after: item.after ?? item.value,
              corrected_at: item.corrected_at ?? item.created_at ?? new Date().toISOString(),
            }))
        : []

    if (!reviewHistory.value.length && Array.isArray(review.confirmed_pose_frame_indices)) {
      reviewHistory.value = review.confirmed_pose_frame_indices.map((frameIndex: number) => ({
        record_id: newId('review_imported'),
        frame_index: frameIndex,
        previous_status: 'pending',
        status: 'confirmed',
        reason: '从旧复核文件的已确认帧迁移',
        reviewed_at: new Date().toISOString(),
        swim_direction: swimDirection.value,
        anterior_hand_check: 'uncertain',
      }))
    }

    const importedRotation =
      payload.transform?.rotation_degrees_clockwise ??
      payload.video?.applied_rotation_degrees_clockwise ??
      0
    rotationDegrees.value = importedRotation === 180 ? 180 : 0
    fps.value = Number(payload.video?.fps ?? payload.fps ?? fps.value) || 60
    reviewerId.value = String(payload.review?.reviewer_id ?? reviewerId.value)
    currentFrame.value = candidateFrames.value[0]?.frame_index ?? 0
    filter.value = 'all'
    message.value = `已载入 ${frames.length} 个姿态候选；AI 原始文件保留为只读来源。`
    await nextTick()
    seekToFrame(currentFrame.value)
  } catch (error) {
    message.value = `候选文件读取失败：${error instanceof Error ? error.message : '格式错误'}`
  } finally {
    input.value = ''
  }
}

function onVideoMetadata() {
  const video = videoElement.value
  if (!video) return
  if (video.videoWidth && video.videoHeight) {
    videoAspectRatio.value = `${video.videoWidth} / ${video.videoHeight}`
    videoWidth.value = video.videoWidth
    videoHeight.value = video.videoHeight
  }
  videoDurationSeconds.value = Number.isFinite(video.duration) ? video.duration : 0
  const canvas = canvasElement.value
  if (canvas) {
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
  }
  seekToFrame(currentFrame.value)
}

function onTimeUpdate() {
  const video = videoElement.value
  if (!video) return
  currentFrame.value = Math.max(0, Math.round(video.currentTime * fps.value))
  if (clipEndSeconds.value != null && video.currentTime >= clipEndSeconds.value) {
    video.pause()
    clipEndSeconds.value = null
  }
}

function seekToFrame(frameIndex: number) {
  const video = videoElement.value
  currentFrame.value = Math.max(0, Math.round(frameIndex))
  if (video?.duration) video.currentTime = Math.min(video.duration, currentFrame.value / fps.value)
  drawPose()
}

function jumpCandidate(offset: -1 | 1) {
  if (!candidateFrames.value.length) return
  const position = currentCandidatePosition.value
  const next =
    position < 0
      ? offset > 0
        ? 0
        : candidateFrames.value.length - 1
      : Math.min(candidateFrames.value.length - 1, Math.max(0, position + offset))
  seekToFrame(candidateFrames.value[next].frame_index)
}

function jumpNextPending() {
  const after = candidateFrames.value.find(
    (frame) => frame.frame_index > currentFrame.value && frameStatus(frame.frame_index) === 'pending',
  )
  const first = candidateFrames.value.find((frame) => frameStatus(frame.frame_index) === 'pending')
  const target = after ?? first
  if (target) seekToFrame(target.frame_index)
  else message.value = '当前候选已全部复核，可以导出训练数据。'
}

async function togglePlayback() {
  const video = videoElement.value
  if (!video) return
  clipEndSeconds.value = null
  if (video.paused) await video.play()
  else video.pause()
}

async function playContextClip() {
  const video = videoElement.value
  if (!video || !video.duration) return
  const center = currentFrame.value / fps.value
  video.currentTime = Math.max(0, center - 0.6)
  clipEndSeconds.value = Math.min(video.duration, center + 0.8)
  await video.play()
}

function addReview(status: Exclude<ReviewStatus, 'pending'>, defaultReason: string) {
  const frame = currentPoseFrame.value
  if (!frame) {
    message.value = '请先跳到一个 AI 候选帧再复核。'
    return
  }
  const previous = frameStatus(frame.frame_index)
  reviewHistory.value.push({
    record_id: newId('review'),
    frame_index: frame.frame_index,
    previous_status: previous,
    status,
    reason: reviewNote.value.trim() || defaultReason,
    reviewed_at: new Date().toISOString(),
    swim_direction: swimDirection.value,
    anterior_hand_check: anteriorCheck.value,
  })
  reviewNote.value = ''
  message.value = `第 ${frame.frame_index} 帧已追加记录：${statusLabels[status]}。AI 原始预测未被覆盖。`
  window.setTimeout(jumpNextPending, 80)
}

function canvasCoordinates(event: PointerEvent) {
  const canvas = canvasElement.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  }
}

function startDrag(event: PointerEvent) {
  const frame = currentPoseFrame.value
  const canvas = canvasElement.value
  const position = canvasCoordinates(event)
  if (!frame || !canvas || !position) return
  const rect = canvas.getBoundingClientRect()
  let nearest: { name: string; distance: number; point: PosePoint } | null = null
  for (const [name, point] of Object.entries(frame.points)) {
    if (point.x == null || point.y == null) continue
    const dx = (point.x - position.x) * rect.width
    const dy = (point.y - position.y) * rect.height
    const distance = Math.hypot(dx, dy)
    if (!nearest || distance < nearest.distance) nearest = { name, distance, point }
  }
  if (!nearest || nearest.distance > 24) return
  selectedPointName.value = nearest.name
  dragState.value = {
    pointerId: event.pointerId,
    frameIndex: frame.frame_index,
    pointName: nearest.name,
    before: deepCopy(nearest.point),
  }
  canvas.setPointerCapture(event.pointerId)
}

function moveDrag(event: PointerEvent) {
  const drag = dragState.value
  const position = canvasCoordinates(event)
  if (!drag || drag.pointerId !== event.pointerId || !position) return
  const frame = poseFrames.value.find((item) => item.frame_index === drag.frameIndex)
  const point = frame?.points[drag.pointName]
  if (!point) return
  point.x = position.x
  point.y = position.y
  point.source = 'human'
  point.confidence = 1
  drawPose()
}

function finishDrag(event: PointerEvent) {
  const drag = dragState.value
  if (!drag || drag.pointerId !== event.pointerId) return
  const frame = poseFrames.value.find((item) => item.frame_index === drag.frameIndex)
  const after = frame?.points[drag.pointName]
  dragState.value = null
  if (!after) return
  correctionHistory.value.push({
    correction_id: newId('correction'),
    frame_index: drag.frameIndex,
    point_name: drag.pointName,
    before: drag.before,
    after: deepCopy(after),
    corrected_at: new Date().toISOString(),
  })
  addReview('corrected', `人工拖动修正${pointNames[drag.pointName] ?? drag.pointName}`)
}

function drawPose() {
  const video = videoElement.value
  const canvas = canvasElement.value
  if (!video || !canvas) return
  if (video.videoWidth && (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight)) {
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
  }
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  const frame = currentPoseFrame.value
  if (!frame) return

  context.strokeStyle = '#8be8f4'
  context.lineWidth = Math.max(2, canvas.width / 720)
  edges.forEach(([startName, endName]) => {
    const start = frame.points[startName]
    const end = frame.points[endName]
    if (start?.x == null || start.y == null || end?.x == null || end.y == null) return
    context.beginPath()
    context.moveTo(start.x * canvas.width, start.y * canvas.height)
    context.lineTo(end.x * canvas.width, end.y * canvas.height)
    context.stroke()
  })

  Object.entries(frame.points).forEach(([name, point]) => {
    if (point.x == null || point.y == null) return
    const selected = name === selectedPointName.value
    context.fillStyle = point.source === 'human' ? '#57ddb3' : selected ? '#ffd271' : '#34c7e5'
    context.beginPath()
    context.arc(
      point.x * canvas.width,
      point.y * canvas.height,
      selected ? Math.max(7, canvas.width / 180) : Math.max(4, canvas.width / 270),
      0,
      Math.PI * 2,
    )
    context.fill()
  })
}

function exportReview() {
  if (!sourcePayload.value || !poseFrames.value.length) {
    message.value = '没有可导出的候选数据。'
    return
  }
  if (!videoUrl.value || !videoWidth.value || !videoHeight.value) {
    message.value = '请先载入对应视频，确保帧率、尺寸和总帧数可以写入训练数据。'
    return
  }
  if (!reviewerId.value.trim()) {
    message.value = '请填写复核人员编号；训练数据必须能够追溯到复核者。'
    return
  }
  const latest = [...latestReviews.value.values()].sort(
    (left, right) => left.frame_index - right.frame_index,
  )
  const originalSource = sourcePayload.value as any
  const originalPoseFrames = deepCopy(
    originalSource.review?.ai_original_pose_frames ??
      originalSource.ai_original?.pose_frames ??
      originalSource.pose_frames ??
      [],
  )
  const sourceCandidateBundle = {
      filename: sourceFilename.value,
      candidate_bundle_version:
        originalSource.candidate_bundle_version ??
        originalSource.review?.source_candidate_bundle?.candidate_bundle_version ??
        originalSource.source_candidate_bundle?.candidate_bundle_version ??
        null,
      source_model:
        originalSource.source_model ??
        originalSource.review?.source_candidate_bundle?.source_model ??
        originalSource.source_candidate_bundle?.source_model ??
        null,
      transform:
        originalSource.transform ??
        originalSource.review?.source_candidate_bundle?.transform ??
        originalSource.source_candidate_bundle?.transform ??
        null,
  }
  const sourceModel = sourceCandidateBundle.source_model as any
  const modelVersion = String(
    sourceModel?.pose_sha256 ?? sourceModel?.run_id ?? sourceModel?.name ?? 'unknown_model',
  )
  const athleteId = String(poseFrames.value[0]?.athlete_id ?? 'unknown_athlete')
  const videoId = String(
    originalSource.video?.video_id ?? sourceModel?.run_id ?? `${athleteId}_${videoName.value}`,
  )
  const ssotCorrections = correctionHistory.value.map((item) => ({
    target_ref: `pose_frames/${item.frame_index}/points/${item.point_name}`,
    before: item.before,
    after: item.after,
    reason: `人工拖动修正${pointNames[item.point_name] ?? item.point_name}`,
    created_at: item.corrected_at,
  }))
  const output = {
    schema_version: '1.0.0',
    video: {
      video_id: videoId,
      ...(originalSource.video?.source_hash
        ? { source_hash: originalSource.video.source_hash }
        : {}),
      fps: fps.value,
      variable_frame_rate: Boolean(originalSource.video?.variable_frame_rate ?? false),
      frame_count: Math.max(1, Math.round(videoDurationSeconds.value * fps.value)),
      width: videoWidth.value,
      height: videoHeight.value,
      camera_view: 'underwater_side',
      local_filename: videoName.value,
      applied_rotation_degrees_clockwise: rotationDegrees.value,
    },
    task: {
      analysis_domain: 'technique',
      phase: 'clean_swim',
      stroke: 'freestyle',
      athlete_id: athleteId,
      lane: null,
      sex_for_grade_table: 'not_provided',
      event_distance: null,
      official_result_s: null,
    },
    scenes: [],
    events: deepCopy(originalSource.events ?? []),
    pose_frames: poseFrames.value,
    metrics: [],
    review: {
      state: reviewCounts.value.pending === 0 ? 'human_reviewed' : 'ai_candidate',
      model_version: modelVersion,
      reviewer_id: reviewerId.value.trim(),
      corrections: ssotCorrections,
      video_review_channel_version: '1.1.0',
      exported_at: new Date().toISOString(),
      source_candidate_bundle: sourceCandidateBundle,
      ai_original_pose_frames: originalPoseFrames,
      ai_original_frame_quality: deepCopy(
        originalSource.review?.ai_original_frame_quality ??
          originalSource.ai_original?.frame_quality ??
          originalSource.frame_quality ??
          [],
      ),
      ai_original_events: deepCopy(
        originalSource.review?.ai_original_events ??
          originalSource.ai_original?.events ??
          originalSource.events ??
          [],
      ),
      protocol: {
        version: 'underwater-side-reflection-v1',
        swim_direction: swimDirection.value,
        anterior_axis: 'image_x_after_rotation',
        vertical_position_used_for_identity: false,
        rule:
          '真人与倒影不得按画面上下位置判断；先按游进方向检查手相对肩和躯干是否在前方，再结合主躯干跨帧连续性确认。',
      },
      pose_frame_review_history: reviewHistory.value,
      pose_frame_review_latest: latest,
      pose_point_correction_history: correctionHistory.value,
      confirmed_pose_frame_indices: latest
        .filter((item) => item.status === 'confirmed' || item.status === 'corrected')
        .map((item) => item.frame_index),
      rejected_reflection_frame_indices: latest
        .filter((item) => item.status === 'rejected_reflection')
        .map((item) => item.frame_index),
      not_measurable_frame_indices: latest
        .filter((item) => item.status === 'not_measurable')
        .map((item) => item.frame_index),
      training_gate: {
        ready: reviewCounts.value.pending === 0 && usableCount.value > 0,
        usable_pose_frames: usableCount.value,
        pending_pose_frames: reviewCounts.value.pending,
        excluded_reflection_frames: reviewCounts.value.rejected_reflection,
        excluded_not_measurable_frames: reviewCounts.value.not_measurable,
        usage_map: {
          confirmed_and_corrected: 'pose_supervision',
          rejected_reflection: 'reflection_tracking_negative',
          not_measurable: 'quality_gate_case',
        },
      },
    },
  }
  const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const base = (videoName.value || sourceFilename.value || 'topswim_review').replace(/\.[^.]+$/, '')
  anchor.href = url
  anchor.download = `${base}_video_review_v1.json`
  anchor.click()
  URL.revokeObjectURL(url)
  message.value = '复核结果已导出。只有“确认真人”和“已修正”帧可进入训练集。'
}

watch([currentFrame, poseFrames], drawPose, { deep: true })

onBeforeUnmount(() => {
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
})
</script>

<template>
  <main class="review-shell">
    <header class="review-header">
      <div>
        <p class="eyebrow">TOPSWIM LAB · 内部训练工具</p>
        <h1>水下侧视视频复核通道</h1>
        <p>
          逐段播放 AI 候选前后画面，确认真人主轨、修正关键点，并将倒影与不可测量帧明确排除。
        </p>
      </div>
      <nav class="header-links" aria-label="复核通道导航">
        <a href="#tutorial">查看复核教程</a>
        <a href="/internal/review">返回原复核页</a>
      </nav>
    </header>

    <section id="tutorial" class="tutorial-card">
      <div class="tutorial-heading">
        <div>
          <p class="eyebrow">交给复核人员阅读</p>
          <h2>七步完成一份视频复核</h2>
        </div>
        <p>
          负责人需要同时提供原视频和与它对应的候选 JSON。网页不会自动上传视频；完成后，复核人员把导出的 JSON 交还负责人。
        </p>
      </div>
      <ol class="tutorial-steps">
        <li><strong>准备文件</strong><span>确认视频文件和候选 JSON 文件名对应同一名运动员、同一片段。</span></li>
        <li><strong>载入视频</strong><span>点击“载入本地视频”。视频只在当前浏览器读取。</span></li>
        <li><strong>载入候选</strong><span>选择 AI 候选 JSON 或上次导出的复核 JSON，确认页面出现候选总数。</span></li>
        <li><strong>检查基础设置</strong><span>核对帧率、画面是否旋正，并选择运动员实际游进方向。</span></li>
        <li><strong>逐个判断</strong><span>播放候选前后 1.4 秒，选择确认真人、倒影干扰或不可测量；看不清时不要猜。</span></li>
        <li><strong>修正清晰点</strong><span>直接拖动错误关键点。修正记录会追加保存，AI 原始位置不会被覆盖。</span></li>
        <li><strong>导出交付</strong><span>待复核数变为 0 后导出训练 JSON，保持文件名不变并交还项目负责人。</span></li>
      </ol>
      <div class="tutorial-boundary">
        <strong>真人与倒影怎么区分？</strong>
        <span>不要看手在画面上面还是下面。先看游进方向上手是否位于肩和躯干前方，再用前后帧确认主躯干轨迹是否连续。仍无法判断就选“不可测量”。</span>
      </div>
    </section>

    <section class="rule-card">
      <strong>倒影判别规则 v1</strong>
      <p>
        不使用“手在画面上方或下方”判断真人。先确定游进方向，再沿旋正后画面的水平轴检查手是否位于肩和躯干前方；同时查看前后帧主躯干是否连续。单帧无法排除倒影时，标记“不可测量”。
      </p>
      <div class="direction-control">
        <span>游进方向</span>
        <button :class="{ active: swimDirection === 'left' }" @click="swimDirection = 'left'">← 向左</button>
        <button :class="{ active: swimDirection === 'right' }" @click="swimDirection = 'right'">向右 →</button>
      </div>
    </section>

    <section class="load-card">
      <label>
        <span>1. 载入本地视频</span>
        <input type="file" accept="video/*" @change="chooseVideo" />
      </label>
      <label>
        <span>2. 载入 AI 候选或旧复核导出 JSON</span>
        <input type="file" accept="application/json,.json" @change="importReviewJson" />
      </label>
      <label class="fps-field">
        <span>视频帧率</span>
        <input v-model.number="fps" type="number" min="1" max="240" step="0.001" />
      </label>
      <label class="reviewer-field">
        <span>复核人员编号</span>
        <input v-model.trim="reviewerId" type="text" maxlength="80" placeholder="例如 R001" />
      </label>
      <button class="export-button" :disabled="!poseFrames.length || !reviewerId" @click="exportReview">
        导出复核训练数据
      </button>
    </section>

    <p class="message" role="status">{{ message }}</p>

    <section class="progress-card">
      <div>
        <strong>{{ reviewedCount }} / {{ candidateFrames.length }}</strong>
        <span>已复核 · {{ reviewProgress }}%</span>
      </div>
      <div class="progress-track"><i :style="{ width: `${reviewProgress}%` }"></i></div>
      <div class="status-summary">
        <span class="confirmed">真人 {{ reviewCounts.confirmed }}</span>
        <span class="corrected">修正 {{ reviewCounts.corrected }}</span>
        <span class="reflection">倒影 {{ reviewCounts.rejected_reflection }}</span>
        <span class="unmeasurable">不可测量 {{ reviewCounts.not_measurable }}</span>
        <span class="pending">待复核 {{ reviewCounts.pending }}</span>
      </div>
    </section>

    <section class="workspace">
      <div class="viewer-column">
        <div
          class="video-stage"
          :class="{ empty: !videoUrl }"
          :style="{ aspectRatio: videoAspectRatio }"
        >
          <video
            ref="videoElement"
            :src="videoUrl"
            playsinline
            muted
            :style="{ transform: `rotate(${rotationDegrees}deg)` }"
            @loadedmetadata="onVideoMetadata"
            @timeupdate="onTimeUpdate"
            @seeked="drawPose"
          ></video>
          <canvas
            ref="canvasElement"
            @pointerdown="startDrag"
            @pointermove="moveDrag"
            @pointerup="finishDrag"
            @pointercancel="finishDrag"
          ></canvas>
          <p v-if="!videoUrl">视频只在本机浏览器中读取，不会自动上传。</p>
        </div>

        <div class="transport">
          <button @click="jumpCandidate(-1)">上一个候选</button>
          <button @click="togglePlayback">播放 / 暂停</button>
          <button class="primary" @click="playContextClip">播放前后 1.4 秒</button>
          <button @click="jumpCandidate(1)">下一个候选</button>
          <button @click="jumpNextPending">下一个待复核</button>
        </div>

        <div class="frame-readout">
          <label>
            当前帧
            <input
              :value="currentFrame"
              type="number"
              min="0"
              @change="seekToFrame(Number(($event.target as HTMLInputElement).value))"
            />
          </label>
          <span>{{ (currentFrame / fps).toFixed(3) }} 秒</span>
          <span v-if="currentCandidatePosition >= 0">
            候选 {{ currentCandidatePosition + 1 }} / {{ candidateFrames.length }}
          </span>
          <span :class="['status-chip', frameStatus(currentFrame)]">
            {{ statusLabels[frameStatus(currentFrame)] }}
          </span>
        </div>
      </div>

      <aside class="review-panel">
        <div>
          <p class="panel-label">前手方向辅助检查</p>
          <h2>只看前后关系，不看上下</h2>
          <div class="hand-checks">
            <span>左手：{{ handPosition('wrist_L') === 'anterior' ? '在肩前方' : handPosition('wrist_L') === 'not_anterior' ? '不在肩前方' : '不可判断' }}</span>
            <span>右手：{{ handPosition('wrist_R') === 'anterior' ? '在肩前方' : handPosition('wrist_R') === 'not_anterior' ? '不在肩前方' : '不可判断' }}</span>
          </div>
          <p class="assist-note">
            这是方向提示，不会自动替你判定真人。倒影可能保留相似的水平位置，所以仍需播放前后片段检查躯干轨迹连续性。
          </p>
        </div>

        <ol class="checklist">
          <li>确认方向：头部和手的前伸方向与游进方向一致。</li>
          <li>查看连续性：主躯干在前后帧中连续移动，没有突然跳到倒影。</li>
          <li>拖动错误关键点；看不清就不要猜，标记不可测量。</li>
        </ol>

        <label class="note-field">
          复核说明（可选）
          <textarea v-model="reviewNote" rows="3" placeholder="例如：下方为水面倒影；右腕被气泡遮挡"></textarea>
        </label>

        <div class="review-actions">
          <button class="confirm" @click="addReview('confirmed', '人工确认真人主轨和关键点')">
            确认真人关键点
          </button>
          <button class="reflection" @click="addReview('rejected_reflection', '水下侧视倒影干扰，排除训练')">
            判为倒影干扰
          </button>
          <button class="unmeasurable" @click="addReview('not_measurable', '画面不足以可靠判定，不进入训练')">
            标记不可测量
          </button>
        </div>

        <div class="selected-point">
          <span>拖动修正</span>
          <strong>{{ selectedPointName ? pointNames[selectedPointName] ?? selectedPointName : '点击任一关键点' }}</strong>
          <small>修正会写入追加历史；AI 原坐标保留在来源候选包中。</small>
        </div>
      </aside>
    </section>

    <section class="timeline-card">
      <div class="timeline-head">
        <div>
          <p class="panel-label">候选时间轴</p>
          <h2>按状态筛选和跳转</h2>
        </div>
        <select v-model="filter">
          <option value="all">全部</option>
          <option value="pending">待复核</option>
          <option value="confirmed">确认真人</option>
          <option value="corrected">已修正</option>
          <option value="rejected_reflection">倒影干扰</option>
          <option value="not_measurable">不可测量</option>
        </select>
      </div>
      <div class="timeline" aria-label="候选帧时间轴">
        <button
          v-for="frame in filteredFrames"
          :key="frame.frame_index"
          :class="[frameStatus(frame.frame_index), { current: frame.frame_index === currentFrame }]"
          :title="`第 ${frame.frame_index} 帧，${(frame.frame_index / fps).toFixed(3)} 秒，${statusLabels[frameStatus(frame.frame_index)]}`"
          @click="seekToFrame(frame.frame_index)"
        >
          <span>{{ (frame.frame_index / fps).toFixed(1) }}s</span>
        </button>
      </div>
    </section>

    <section class="training-gate" :class="{ ready: reviewCounts.pending === 0 && usableCount > 0 }">
      <div>
        <p class="panel-label">训练门控</p>
        <h2>{{ reviewCounts.pending === 0 && usableCount > 0 ? '本批姿态帧可以进入训练集' : '尚不能进入训练集' }}</h2>
      </div>
      <p>
        可用真人帧 {{ usableCount }}；待复核 {{ reviewCounts.pending }}；排除倒影
        {{ reviewCounts.rejected_reflection }}；不可测量 {{ reviewCounts.not_measurable }}。
      </p>
    </section>
  </main>
</template>

<style scoped>
:global(*) { box-sizing: border-box; }
:global(body) { margin: 0; background: #02141c; color: #e8f7fa; font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif; }
:global(button), :global(input), :global(textarea), :global(select) { font: inherit; }
.review-shell { min-height: 100vh; padding: 28px clamp(18px, 4vw, 64px) 64px; background: radial-gradient(circle at 80% 0%, rgba(35, 145, 173, .15), transparent 34%), #02141c; }
.review-header { display: flex; justify-content: space-between; gap: 32px; align-items: flex-start; max-width: 1500px; margin: 0 auto 22px; }
.review-header h1 { margin: 4px 0 10px; font-size: clamp(28px, 4vw, 48px); letter-spacing: -.035em; }
.review-header p { margin: 0; color: #9bbcc5; max-width: 800px; line-height: 1.7; }
.review-header a { color: #7ee0ef; text-decoration: none; border: 1px solid #275764; padding: 10px 14px; border-radius: 8px; white-space: nowrap; }
.header-links { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.eyebrow, .panel-label { color: #53c7dc !important; font-size: 12px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; }
.rule-card, .tutorial-card, .load-card, .progress-card, .timeline-card, .training-gate { max-width: 1500px; margin: 0 auto 16px; border: 1px solid #183d49; background: rgba(5, 31, 41, .86); border-radius: 12px; }
.tutorial-card { padding: 22px 20px; scroll-margin-top: 18px; }
.tutorial-heading { display: grid; grid-template-columns: minmax(260px, .75fr) minmax(320px, 1.25fr); gap: 28px; align-items: end; margin-bottom: 18px; }
.tutorial-heading h2 { margin: 5px 0 0; font-size: 24px; }
.tutorial-heading p { margin: 0; color: #a6c3ca; line-height: 1.65; }
.tutorial-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px; margin: 0; padding: 0; list-style: none; counter-reset: review-step; }
.tutorial-steps li { counter-increment: review-step; min-height: 126px; padding: 15px; border: 1px solid #214b57; border-radius: 8px; background: #062630; display: grid; align-content: start; gap: 7px; }
.tutorial-steps li::before { content: counter(review-step, decimal-leading-zero); color: #54c9df; font-size: 12px; font-weight: 800; letter-spacing: .12em; }
.tutorial-steps strong { color: #d5f3f7; }
.tutorial-steps span { color: #96b6be; font-size: 13px; line-height: 1.55; }
.tutorial-boundary { margin-top: 10px; display: grid; grid-template-columns: auto 1fr; gap: 14px; padding: 14px 15px; border-left: 3px solid #d8ad52; background: #172f35; }
.tutorial-boundary span { color: #b7cdd2; line-height: 1.6; }
.rule-card { padding: 18px 20px; display: grid; grid-template-columns: auto 1fr auto; gap: 18px; align-items: center; }
.rule-card strong { color: #b5f0f7; }
.rule-card p { margin: 0; color: #a6c3ca; line-height: 1.6; }
.direction-control { display: flex; align-items: center; gap: 8px; }
.direction-control span { color: #9bbcc5; font-size: 13px; }
button, select, input, textarea { border: 1px solid #285562; background: #082a36; color: #e8f7fa; border-radius: 7px; }
button { padding: 9px 12px; cursor: pointer; }
button:hover { border-color: #55cde1; }
button:disabled { opacity: .45; cursor: not-allowed; }
button.active, button.primary { background: #0b687d; border-color: #56d4e9; }
.load-card { display: grid; grid-template-columns: 1.05fr 1.35fr 120px 150px auto; gap: 14px; padding: 16px 20px; align-items: end; }
.load-card label, .note-field { display: grid; gap: 7px; color: #a9c7ce; font-size: 13px; }
.load-card input { width: 100%; padding: 9px; }
.export-button { background: #d8ad52; border-color: #f1d58e; color: #09212a; font-weight: 800; }
.message { max-width: 1500px; margin: 0 auto 16px; min-height: 22px; color: #a9c7ce; }
.progress-card { padding: 16px 20px; display: grid; grid-template-columns: auto minmax(160px, 1fr) auto; align-items: center; gap: 18px; }
.progress-card > div:first-child { display: flex; gap: 8px; align-items: baseline; }
.progress-card strong { font-size: 22px; }
.progress-card span { color: #a9c7ce; font-size: 13px; }
.progress-track { height: 7px; border-radius: 999px; overflow: hidden; background: #0b2731; }
.progress-track i { display: block; height: 100%; background: #45c5d9; }
.status-summary { display: flex; gap: 10px; flex-wrap: wrap; }
.status-summary span { border-left: 3px solid currentColor; padding-left: 7px; }
.confirmed { color: #79e2c0 !important; }
.corrected { color: #f2ce7c !important; }
.reflection { color: #ff9f7b !important; }
.unmeasurable { color: #b7adcf !important; }
.pending { color: #8da9b0 !important; }
.workspace { max-width: 1500px; margin: 0 auto 16px; display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(310px, .72fr); gap: 16px; }
.viewer-column, .review-panel { border: 1px solid #183d49; background: rgba(5, 31, 41, .86); border-radius: 12px; overflow: hidden; }
.video-stage { position: relative; aspect-ratio: 16 / 9; background: #000a0e; overflow: hidden; touch-action: none; }
.video-stage video, .video-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.video-stage canvas { z-index: 2; cursor: crosshair; }
.video-stage > p { position: absolute; inset: 0; display: grid; place-items: center; color: #668892; }
.transport, .frame-readout { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 12px 14px; border-top: 1px solid #173b47; }
.frame-readout { color: #9fbfc7; font-size: 13px; }
.frame-readout label { display: flex; gap: 8px; align-items: center; }
.frame-readout input { width: 100px; padding: 7px; }
.status-chip { margin-left: auto; padding: 5px 9px; border-radius: 999px; background: #0b2731; }
.review-panel { padding: 20px; display: flex; flex-direction: column; gap: 18px; }
.review-panel h2, .timeline-card h2, .training-gate h2 { margin: 4px 0 10px; font-size: 21px; }
.hand-checks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.hand-checks span { border: 1px solid #234d59; background: #082732; padding: 10px; border-radius: 7px; color: #c4e2e8; }
.assist-note { color: #86aab3; line-height: 1.55; font-size: 13px; }
.checklist { margin: 0; padding-left: 20px; color: #b3cbd1; line-height: 1.75; }
.note-field textarea { width: 100%; resize: vertical; padding: 10px; }
.review-actions { display: grid; gap: 8px; }
.review-actions button { font-weight: 700; }
.review-actions .confirm { border-color: #4fbd9d; background: #0d4e43; }
.review-actions .reflection { border-color: #a95845; background: #4a241e; }
.review-actions .unmeasurable { border-color: #756d8d; background: #302d3b; }
.selected-point { border-top: 1px solid #1b414c; padding-top: 15px; display: grid; gap: 5px; }
.selected-point span, .selected-point small { color: #86aab3; }
.timeline-card { padding: 18px 20px; }
.timeline-head { display: flex; justify-content: space-between; align-items: center; gap: 20px; }
.timeline-head p, .timeline-head h2 { margin-bottom: 0; }
.timeline-head select { padding: 8px 10px; }
.timeline { display: flex; gap: 5px; overflow-x: auto; padding: 15px 2px 5px; }
.timeline button { min-width: 54px; height: 42px; padding: 4px; border-bottom-width: 4px; font-size: 11px; color: #adc8ce; }
.timeline button.pending { border-bottom-color: #607b82; }
.timeline button.confirmed { border-bottom-color: #57d5ad; }
.timeline button.corrected { border-bottom-color: #e7bd60; }
.timeline button.rejected_reflection { border-bottom-color: #e47758; }
.timeline button.not_measurable { border-bottom-color: #968aae; }
.timeline button.current { outline: 2px solid #74dcef; outline-offset: 1px; }
.training-gate { padding: 19px 20px; display: flex; justify-content: space-between; align-items: center; gap: 24px; border-left: 5px solid #8a7d5d; }
.training-gate.ready { border-left-color: #57d5ad; }
.training-gate p { margin: 0; color: #a9c7ce; }
@media (max-width: 980px) {
  .rule-card, .tutorial-heading, .load-card, .progress-card, .workspace { grid-template-columns: 1fr; }
  .tutorial-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .review-header, .training-gate { align-items: flex-start; flex-direction: column; }
  .direction-control { flex-wrap: wrap; }
  .status-chip { margin-left: 0; }
}
@media (max-width: 620px) {
  .tutorial-steps { grid-template-columns: 1fr; }
  .tutorial-boundary { grid-template-columns: 1fr; }
}
</style>
