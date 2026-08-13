<script setup lang="ts">
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileVideo,
  Gauge,
  ScanSearch,
  ShieldCheck,
  Upload,
} from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { recordInput } from '../lib/audit'
import { formatSeconds, publicApiFetch } from '../lib/reportApi'

type QualityKey =
  | 'fullAthlete'
  | 'poolWall'
  | 'distanceReference'
  | 'occlusionFree'
  | 'startVisible'
  | 'turnVisible'
  | 'breakoutVisible'
  | 'finishVisible'

type ReviewEvent = {
  name: string
  timestamp: number | null
  confidence: number
  reviewed: boolean
  sourceType: 'user_input' | 'directly_observed' | 'model_detected'
}

const currentStep = ref(1)
const selectedFile = ref<File>()
const videoUrl = ref('')
const videoDuration = ref(0)
const videoWidth = ref(0)
const videoHeight = ref(0)
const videoFps = ref(60)
const fileError = ref('')
const localReadProgress = ref(0)
const analysisProgress = ref(0)
const analysisState = ref<'idle' | 'ready' | 'running' | 'completed'>('idle')
const planState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const planError = ref('')
const targetPlan = ref<any>()

const form = ref({
  athleteName: '',
  sex: 'male',
  age: 16,
  stroke: 'freestyle',
  distance: 200,
  courseType: 'LCM',
  startType: 'block_start',
  knownStartTime: null as number | null,
  knownFinishTime: null as number | null,
  videoType: 'full_race',
  currentTime: 134.8,
  personalBest: 133.9,
  currentLevel: '二级运动员',
  targetLevel: '一级运动员',
  cameraView: 'side',
  knownDistanceMarkers: '池壁、50 米线',
  splits: [31.82, 33.42, 34.21, 35.35],
})

const quality = ref<Record<QualityKey, boolean>>({
  fullAthlete: true,
  poolWall: true,
  distanceReference: true,
  occlusionFree: true,
  startVisible: true,
  turnVisible: true,
  breakoutVisible: true,
  finishVisible: true,
})

const lowConfidenceEvents = ref<ReviewEvent[]>([])

const steps = [
  ['01', '上传视频', '检查文件与画面参数'],
  ['02', '比赛信息', '建立成绩上下文'],
  ['03', '质量检查', '确定可分析范围'],
  ['04', '自动分析', '提取事件与证据'],
  ['05', '关键审核', '只核对低置信事件'],
  ['06', '生成报告', '等级差距与训练计划'],
]

const selectedFileSummary = computed(() =>
  selectedFile.value
    ? `${selectedFile.value.name} · ${(selectedFile.value.size / 1024 / 1024).toFixed(1)} MB`
    : '尚未选择视频',
)

const availableMetrics = computed(() => {
  const values =
    form.value.distance === 25 && form.value.startType !== 'block_start'
      ? ['训练实测用时与关键事件']
      : ['总成绩与等级差距', '用户输入分段与目标分段']
  if (quality.value.startVisible) values.push('出发与 15 米时间线')
  if (form.value.distance > 25 && quality.value.turnVisible && quality.value.poolWall) {
    values.push('转身前后时间')
  }
  if (quality.value.breakoutVisible) values.push('破水与第一划衔接')
  if (quality.value.fullAthlete) values.push('划水次数与划频候选')
  if (quality.value.distanceReference) values.push('标定范围内的距离与速度估算')
  return values
})

const unavailableMetrics = computed(() => {
  const values = ['三维关节角', '真实推进力', '上下肢推进贡献率']
  if (!quality.value.distanceReference) values.push('米/秒速度、划距和 Stroke Index')
  if (!quality.value.turnVisible) values.push('转身阶段拆解')
  if (!quality.value.startVisible) values.push('出发与 0–15 米')
  if (!quality.value.occlusionFree) values.push('遮挡区间的划水周期')
  return values
})

const unresolvedReviews = computed(
  () =>
    lowConfidenceEvents.value.filter(
      (event) => event.timestamp !== null && event.confidence < 0.85 && !event.reviewed,
    ).length,
)
const invalidEventCount = computed(
  () =>
    lowConfidenceEvents.value.filter(
      (event) =>
        event.timestamp !== null &&
        (!Number.isFinite(event.timestamp) ||
          event.timestamp < 0 ||
          (videoDuration.value > 0 && event.timestamp > videoDuration.value)),
    ).length,
)
const segmentLength = computed(() => (form.value.courseType === 'LCM' ? 50 : 25))
const splitRanges = computed(() =>
  form.value.splits.map((_, index) => ({
    start: index * segmentLength.value,
    end: (index + 1) * segmentLength.value,
  })),
)

watch(
  () => [form.value.distance, form.value.courseType] as const,
  () => {
    const count = Math.max(1, Math.round(form.value.distance / segmentLength.value))
    const base = Number((form.value.currentTime / count).toFixed(2))
    form.value.splits = Array.from({ length: count }, (_, index) =>
      index === count - 1
        ? Number((form.value.currentTime - base * (count - 1)).toFixed(2))
        : base,
    )
  },
)

watch(
  () => form.value.currentTime,
  (currentTime) => {
    if (form.value.distance === 25) {
      form.value.splits = [Number(currentTime.toFixed(2))]
    }
  },
)

watch(
  () => [form.value.knownStartTime, form.value.knownFinishTime] as const,
  ([start, finish]) => {
    if (
      typeof start === 'number' &&
      typeof finish === 'number' &&
      Number.isFinite(start) &&
      Number.isFinite(finish) &&
      finish > start
    ) {
      form.value.currentTime = Number((finish - start).toFixed(3))
    }
  },
)

function withinVideo(timestamp: number | null) {
  return (
    timestamp !== null &&
    Number.isFinite(timestamp) &&
    timestamp >= 0 &&
    (videoDuration.value <= 0 || timestamp <= videoDuration.value)
  )
}

function buildReviewEvents() {
  const startName =
    form.value.startType === 'wall_push'
      ? '蹬壁'
      : form.value.startType === 'flying_start'
        ? '途中游计时起点'
        : '离台'
  const events: ReviewEvent[] = [
    {
      name: startName,
      timestamp:
        typeof form.value.knownStartTime === 'number' ? form.value.knownStartTime : null,
      confidence: 1,
      reviewed: typeof form.value.knownStartTime === 'number',
      sourceType: 'user_input',
    },
    {
      name: '触壁',
      timestamp:
        typeof form.value.knownFinishTime === 'number' ? form.value.knownFinishTime : null,
      confidence: 1,
      reviewed: typeof form.value.knownFinishTime === 'number',
      sourceType: 'user_input',
    },
  ]
  lowConfidenceEvents.value = events.map((event) =>
    event.timestamp !== null && !withinVideo(event.timestamp)
      ? { ...event, timestamp: null, confidence: 0, reviewed: false }
      : event,
  )
}

function chooseVideo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  fileError.value = ''
  if (!file.type.startsWith('video/')) {
    fileError.value = '请选择 MP4、MOV 或浏览器支持的视频文件。'
    return
  }
  if (file.size > 2 * 1024 * 1024 * 1024) {
    fileError.value = '大众上传版单个文件暂不超过 2 GB。'
    return
  }
  selectedFile.value = file
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  videoUrl.value = URL.createObjectURL(file)
  localReadProgress.value = 35
  recordInput({
    event_type: 'public_report_video_selected',
    target_ref: 'public-analysis/video',
    value: { name: file.name, size: file.size, mime_type: file.type },
    context: { binary_not_in_audit_log: true },
  })
}

function onMetadata(event: Event) {
  const video = event.target as HTMLVideoElement
  videoDuration.value = video.duration
  videoWidth.value = video.videoWidth
  videoHeight.value = video.videoHeight
  localReadProgress.value = 100
  analysisState.value = 'ready'
  if (video.duration > 600) {
    fileError.value = '视频超过 10 分钟；当前 MVP 建议裁剪到单场比赛或完整泳段。'
  }
}

function goToStep(step: number) {
  currentStep.value = Math.max(1, Math.min(6, step))
}

async function runAnalysisPreview() {
  analysisState.value = 'running'
  analysisProgress.value = 0
  const timer = window.setInterval(() => {
    analysisProgress.value = Math.min(92, analysisProgress.value + 8)
  }, 100)
  await new Promise((resolve) => window.setTimeout(resolve, 1100))
  window.clearInterval(timer)
  analysisProgress.value = 100
  analysisState.value = 'completed'
  buildReviewEvents()
  recordInput({
    event_type: 'public_analysis_preview_completed',
    target_ref: 'public-analysis/automatic-analysis',
    value: {
      available_metrics: availableMetrics.value,
      unavailable_metrics: unavailableMetrics.value,
      model_scope: 'demonstration_only',
    },
  })
}

async function generatePlan() {
  planState.value = 'loading'
  planError.value = ''
  try {
    targetPlan.value = await publicApiFetch('target-plan', {
      method: 'POST',
      body: JSON.stringify({
        sex: form.value.sex,
        stroke: form.value.stroke,
        distance: form.value.distance,
        course_type: form.value.courseType,
        current_time_ms: Math.round(form.value.currentTime * 1000),
        current_splits_ms: form.value.splits.map((value) => Math.round(value * 1000)),
        current_level: form.value.currentLevel,
        target_level: form.value.targetLevel,
        start_type: form.value.startType,
        video_duration_ms: videoDuration.value
          ? Math.round(videoDuration.value * 1000)
          : undefined,
        reviewed_events: lowConfidenceEvents.value
          .filter((event) => event.reviewed && withinVideo(event.timestamp))
          .map((event) => ({
            name: event.name,
            timestamp_ms: Math.round((event.timestamp as number) * 1000),
            confidence: event.confidence,
            reviewed: event.reviewed,
            source_type: event.sourceType,
          })),
      }),
    })
    planState.value = 'ready'
    recordInput({
      event_type: 'target_plan_generated',
      target_ref: 'public-analysis/target-plan',
      value: {
        target_level: form.value.targetLevel,
        gap_ms: targetPlan.value.gap_ms,
        formula_version: targetPlan.value.personalized?.formula_version ?? null,
      },
    })
  } catch (error) {
    planState.value = 'error'
    planError.value = error instanceof Error ? error.message : '目标计划生成失败'
  }
}

onBeforeUnmount(() => {
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
})
</script>

<template>
  <div class="page public-analysis-page">
    <section class="page-hero public-flow-hero">
      <div class="container page-hero-grid">
        <div>
          <p class="eyebrow">大众上传版</p>
          <h1>从一段比赛视频，得到可执行的表现报告。</h1>
        </div>
        <div class="page-hero-aside">
          <p>模型负责寻找比赛事件和可见数据；你只审核影响报告的关键帧。最终交付是等级差距、目标分段、主要时间损失与复测标准。</p>
          <div class="flow-boundary"><ShieldCheck :size="18" />视频不完整时生成部分报告，不会补造不可见数据。</div>
        </div>
      </div>
    </section>

    <section class="public-flow-shell container">
      <nav class="flow-stepper" aria-label="分析步骤">
        <button
          v-for="([number, title, detail], index) in steps"
          :key="number"
          type="button"
          :class="{ active: currentStep === index + 1, done: currentStep > index + 1 }"
          @click="goToStep(index + 1)"
        >
          <span>{{ currentStep > index + 1 ? '✓' : number }}</span>
          <strong>{{ title }}</strong>
          <small>{{ detail }}</small>
        </button>
      </nav>

      <section v-show="currentStep === 1" class="flow-panel">
        <header><span>步骤 1</span><div><h2>上传比赛或训练视频</h2><p>先验证文件和画面参数，不在此阶段生成任何表现结论。</p></div></header>
        <div class="upload-stage">
          <label class="upload-drop">
            <Upload :size="30" />
            <strong>选择视频文件</strong>
            <span>MP4 / MOV · 建议水面侧视 · 单场比赛或完整泳段</span>
            <input type="file" accept="video/mp4,video/quicktime,video/*" @change="chooseVideo" />
          </label>
          <video v-if="videoUrl" :src="videoUrl" controls preload="metadata" @loadedmetadata="onMetadata" />
        </div>
        <div class="upload-meta">
          <article><FileVideo :size="18" /><div><small>文件</small><strong>{{ selectedFileSummary }}</strong></div></article>
          <article><Gauge :size="18" /><div><small>画面</small><strong>{{ videoWidth ? `${videoWidth}×${videoHeight}` : '待读取' }}</strong></div></article>
          <article><ScanSearch :size="18" /><div><small>时长 / 帧率</small><strong>{{ videoDuration ? `${formatSeconds(videoDuration)} / ${videoFps} fps（待服务端核验）` : '待读取' }}</strong></div></article>
        </div>
        <div class="flow-progress"><span :style="{ width: `${localReadProgress}%` }"></span></div>
        <p v-if="fileError" class="flow-error"><CircleAlert :size="16" />{{ fileError }}</p>
        <footer><button class="button button-primary" :disabled="!selectedFile" @click="goToStep(2)">填写比赛信息 <ArrowRight :size="16" /></button></footer>
      </section>

      <section v-show="currentStep === 2" class="flow-panel">
        <header><span>步骤 2</span><div><h2>填写运动员和比赛信息</h2><p>官方成绩、用户输入和视频估算分别保存，不会互相冒充。</p></div></header>
        <div class="race-form-grid">
          <label>姓名<input v-model="form.athleteName" placeholder="运动员姓名" /></label>
          <label>性别<select v-model="form.sex"><option value="male">男</option><option value="female">女</option></select></label>
          <label>年龄<input v-model.number="form.age" type="number" min="5" max="100" /></label>
          <label>泳姿<select v-model="form.stroke"><option value="freestyle">自由泳</option><option value="backstroke">仰泳（预留）</option><option value="breaststroke">蛙泳（预留）</option><option value="butterfly">蝶泳（预留）</option><option value="medley">混合泳（预留）</option></select></label>
          <label>距离<select v-model.number="form.distance"><option :value="25">25 米训练测试</option><option :value="50">50 米</option><option :value="100">100 米</option><option :value="200">200 米</option><option :value="400">400 米</option></select></label>
          <label>池型<select v-model="form.courseType"><option value="LCM">50 米池</option><option value="SCM">25 米池</option><option value="SCY">25 码池（不判定中国官方等级）</option></select></label>
          <label v-if="form.distance === 25">25 米起始方式<select v-model="form.startType"><option value="block_start">标准比赛出发</option><option value="wall_push">蹬壁出发（不换算等级）</option><option value="flying_start">途中游飞行 25 米（不换算等级）</option></select></label>
          <label>视频内计时起点（秒）<input v-model.number="form.knownStartTime" type="number" min="0" :max="videoDuration || undefined" step="0.001" placeholder="例如 1.300" /></label>
          <label>视频内到边时间（秒）<input v-model.number="form.knownFinishTime" type="number" min="0" :max="videoDuration || undefined" step="0.001" placeholder="例如 13.400" /></label>
          <label>视频类型<select v-model="form.videoType"><option value="full_race">完整比赛</option><option value="single_length">单个泳段</option><option value="turn">转身</option><option value="start">出发</option><option value="technique_training">技术训练</option></select></label>
          <label>拍摄视角<select v-model="form.cameraView"><option value="side">水面侧视</option><option value="front">正面</option><option value="overhead">俯视</option><option value="unknown">未知</option></select></label>
          <label>{{ form.distance === 25 ? '当前 25 米实测成绩（秒）' : '当前正式成绩（秒）' }}<input v-model.number="form.currentTime" type="number" min="1" step="0.01" /></label>
          <label>个人最好成绩（秒）<input v-model.number="form.personalBest" type="number" min="1" step="0.01" /></label>
          <label>当前等级<select v-model="form.currentLevel"><option>三级运动员</option><option>二级运动员</option><option>一级运动员</option><option>运动健将</option><option>国际级运动健将</option></select></label>
          <label>目标等级<select v-model="form.targetLevel"><option>三级运动员</option><option>二级运动员</option><option>一级运动员</option><option>运动健将</option><option>国际级运动健将</option></select></label>
          <label class="wide-field">已知距离标志<input v-model="form.knownDistanceMarkers" placeholder="例如：池壁、15 米线、泳道线标志" /></label>
        </div>
        <div class="split-inputs">
          <strong>当前 {{ form.splits.length }}×{{ segmentLength }} 米分段（秒）</strong>
          <label v-for="(range, index) in splitRanges" :key="range.start">{{ range.start }}–{{ range.end }} 米<input v-model.number="form.splits[index]" type="number" min="1" step="0.01" /></label>
          <span>分段合计 {{ formatSeconds(form.splits.reduce((sum, value) => sum + value, 0)) }}</span>
        </div>
        <footer><button @click="goToStep(1)">上一步</button><button class="button button-primary" @click="goToStep(3)">检查可分析性 <ArrowRight :size="16" /></button></footer>
      </section>

      <section v-show="currentStep === 3" class="flow-panel">
        <header><span>步骤 3</span><div><h2>视频质量与可分析性检查</h2><p>可见性决定报告范围。无法分析的项目会带原因保留，而不是静默省略。</p></div></header>
        <div class="quality-grid">
          <label><input v-model="quality.fullAthlete" type="checkbox" />完整运动员持续可见</label>
          <label><input v-model="quality.poolWall" type="checkbox" />池壁清晰可见</label>
          <label><input v-model="quality.distanceReference" type="checkbox" />存在稳定距离参照</label>
          <label><input v-model="quality.occlusionFree" type="checkbox" />主要区间无严重遮挡</label>
          <label><input v-model="quality.startVisible" type="checkbox" />出发事件可见</label>
          <label><input v-model="quality.turnVisible" type="checkbox" />转身事件可见</label>
          <label><input v-model="quality.breakoutVisible" type="checkbox" />破水事件可见</label>
          <label><input v-model="quality.finishVisible" type="checkbox" />触壁事件可见</label>
        </div>
        <div class="analysis-scope-grid">
          <article><header><Check :size="18" />本次可分析</header><ul><li v-for="item in availableMetrics" :key="item">{{ item }}</li></ul></article>
          <article class="unavailable"><header><CircleAlert :size="18" />本次不输出</header><ul><li v-for="item in unavailableMetrics" :key="item">{{ item }}</li></ul></article>
        </div>
        <footer><button @click="goToStep(2)">上一步</button><button class="button button-primary" @click="goToStep(4)">进入自动分析 <ArrowRight :size="16" /></button></footer>
      </section>

      <section v-show="currentStep === 4" class="flow-panel">
        <header><span>步骤 4</span><div><h2>建立受视频时长约束的事件候选</h2><p>当前生产事件模型尚未接入。本步骤只载入用户已知锚点，并在进入报告前执行时间轴硬校验。</p></div></header>
        <div class="pipeline-list">
          <article><span>01</span><div><strong>运动员检测与跟踪</strong><p>单运动员侧视；多人比赛必须先锁定泳道。</p></div><em>生产模型尚未接入</em></article>
          <article><span>02</span><div><strong>比赛时间轴事件</strong><p>任何候选必须满足 0 ≤ 事件时间 ≤ 视频时长；越界结果直接排除。</p></div><em>{{ analysisState === 'completed' ? '已完成边界校验' : '待运行' }}</em></article>
          <article><span>03</span><div><strong>划水周期与表现指标</strong><p>只在持续可见时输出划数和划频。</p></div><em>{{ quality.fullAthlete ? '条件满足' : '不可测量' }}</em></article>
          <article><span>04</span><div><strong>距离、速度与关键帧</strong><p>速度只在标定范围内估算，每项结果保存置信度。</p></div><em>{{ quality.distanceReference ? '可标定估算' : '不可测量' }}</em></article>
        </div>
        <div class="flow-progress"><span :style="{ width: `${analysisProgress}%` }"></span></div>
        <button class="button button-primary" :disabled="analysisState === 'running'" @click="runAnalysisPreview">{{ analysisState === 'running' ? '正在校验' : analysisState === 'completed' ? '重新校验事件' : '校验事件时间轴' }}</button>
        <p class="capability-warning"><CircleAlert :size="17" />尚未接入的模型不会生成伪候选。已知起点和到边时间来自你的输入，并明确保存为用户输入。</p>
        <footer><button @click="goToStep(3)">上一步</button><button :disabled="analysisState !== 'completed'" class="button button-primary" @click="goToStep(5)">审核关键事件 <ArrowRight :size="16" /></button></footer>
      </section>

      <section v-show="currentStep === 5" class="flow-panel">
        <header><span>步骤 5</span><div><h2>只审核影响报告的关键事件</h2><p>不要求大众用户逐帧标全身关键点。高置信事件直接列为证据，低置信事件才需确认。</p></div></header>
        <div class="minimal-review-list">
          <article v-for="event in lowConfidenceEvents" :key="event.name" :class="{ attention: event.confidence < 0.85 && !event.reviewed }">
            <div><strong>{{ event.name }}</strong><span>{{ event.sourceType === 'user_input' ? '用户输入' : `置信度 ${Math.round(event.confidence * 100)}%` }}</span></div>
            <label>视频时间（秒）<input v-model.number="event.timestamp" type="number" min="0" :max="videoDuration || undefined" step="0.001" placeholder="未提供" /></label>
            <label class="review-check"><input v-model="event.reviewed" type="checkbox" :disabled="!withinVideo(event.timestamp)" />已核对</label>
            <em>{{ event.timestamp === null ? '未提供，不进入报告' : withinVideo(event.timestamp) ? '时间轴有效' : '越界，禁止进入报告' }}</em>
          </article>
        </div>
        <p>低置信待审核 {{ unresolvedReviews }} 个；越界事件 {{ invalidEventCount }} 个。未提供或未复核事件会被排除，但不会阻止生成部分报告。</p>
        <footer><button @click="goToStep(4)">上一步</button><button class="button button-primary" @click="goToStep(6)">生成报告 <ArrowRight :size="16" /></button></footer>
      </section>

      <section v-show="currentStep === 6" class="flow-panel">
        <header><span>步骤 6</span><div><h2>{{ form.distance === 25 ? '生成 25 米训练换算报告' : '生成等级差距与个性化表现计划' }}</h2><p>{{ form.distance === 25 ? '25 米没有中国官方等级项目；系统提供可追溯的出发训练换算目标。' : '国家标准只提供最终成绩线，所有目标分段都明确标记为 AI 推荐。' }}</p></div></header>
        <button class="button button-primary" :disabled="planState === 'loading' || form.courseType === 'SCY'" @click="generatePlan">{{ planState === 'loading' ? '正在计算' : form.distance === 25 && form.startType !== 'block_start' ? '生成 25 米部分训练报告' : form.distance === 25 ? '生成非官方 25 米训练参考' : '查询官方标准并生成计划' }}</button>
        <p v-if="form.courseType === 'SCY'" class="flow-error"><CircleAlert :size="16" />25 码池不得直接判定中国官方等级；后续只能提供“非官方换算参考”。</p>
        <p v-else-if="form.distance === 25 && form.startType !== 'block_start'" class="official-disclaimer"><CircleAlert :size="16" />当前起始方式不做等级换算，但可以生成包含实测成绩、有效事件和数据边界的部分训练报告。</p>
        <p v-else-if="form.distance === 25" class="official-disclaimer"><CircleAlert :size="16" />25 米训练目标由对应 50 米长池官方等级成绩乘以首 25 米比例得到，不是官方等级标准。</p>
        <p v-if="planError" class="flow-error"><CircleAlert :size="16" />{{ planError }}</p>
        <div v-if="targetPlan" class="plan-result">
          <div v-if="targetPlan.comparison_available" class="plan-summary">
            <article><small>当前成绩</small><strong>{{ formatSeconds(form.currentTime) }}</strong></article>
            <article><small>{{ targetPlan.standard.is_official ? `${form.targetLevel}官方线` : `${form.targetLevel}训练换算参考` }}</small><strong>{{ targetPlan.standard.target_time }}</strong></article>
            <article><small>总差距</small><strong>{{ (targetPlan.gap_ms / 1000).toFixed(2) }} 秒</strong></article>
            <article><small>差距比例</small><strong>{{ targetPlan.gap_percent }}%</strong></article>
          </div>
          <div v-if="targetPlan.standard && !targetPlan.standard.is_official" class="analysis-scope-grid">
            <article>
              <header><ShieldCheck :size="18" />换算依据</header>
              <p>对应 50 米长池等级线 {{ targetPlan.benchmark.source_50m_time }} × {{ (targetPlan.benchmark.conversion_ratio * 100).toFixed(2) }}% = 25 米目标 {{ targetPlan.standard.target_time }}</p>
              <small>公式版本 {{ targetPlan.benchmark.formula_version }} · 置信度 {{ Math.round(targetPlan.benchmark.confidence * 100) }}%</small>
            </article>
            <article class="unavailable">
              <header><CircleAlert :size="18" />适用边界</header>
              <p>{{ targetPlan.benchmark.scope }}</p>
            </article>
          </div>
          <div v-if="!targetPlan.comparison_available" class="analysis-scope-grid">
            <article>
              <header><Check :size="18" />训练实测结果</header>
              <p>{{ targetPlan.training_test.start_type_label }} · 实测 {{ targetPlan.training_test.current_time }} · 视频时长 {{ targetPlan.training_test.video_duration || '未提供' }}</p>
              <small>有效并已复核事件 {{ targetPlan.training_test.reviewed_events.length }} 个</small>
            </article>
            <article class="unavailable">
              <header><CircleAlert :size="18" />等级比较未输出</header>
              <p>{{ targetPlan.training_test.limitation_note }}</p>
            </article>
          </div>
          <div v-if="!targetPlan.comparison_available && targetPlan.training_test.reviewed_events.length" class="target-split-table">
            <div><strong>关键事件</strong><strong>视频时间</strong><strong>来源</strong><strong>状态</strong></div>
            <div v-for="event in targetPlan.training_test.reviewed_events" :key="event.name">
              <span>{{ event.name }}</span>
              <span>{{ (event.timestamp_ms / 1000).toFixed(3) }} 秒</span>
              <strong>{{ event.source_type === 'user_input' ? '用户输入' : '模型候选' }}</strong>
              <span>{{ event.reviewed ? '已复核' : '待复核' }}</span>
            </div>
          </div>
          <div v-if="targetPlan.comparison_available" class="target-split-table">
            <div><strong>分段</strong><strong>当前</strong><strong>个性化目标</strong><strong>需改善</strong></div>
            <div v-for="split in targetPlan.personalized.splits" :key="split.segment_index">
              <span>{{ split.distance_start_m }}–{{ split.distance_end_m }} 米</span>
              <span>{{ split.current_value }}</span>
              <strong>{{ split.target_value }}</strong>
              <span>{{ split.required_improvement }}</span>
            </div>
          </div>
          <p v-if="targetPlan.personalized">{{ targetPlan.personalized.rationale }}</p>
          <p class="official-disclaimer">{{ targetPlan.disclaimer }}</p>
        </div>
        <div class="report-next-actions">
          <RouterLink class="button button-secondary" to="/report/demo">查看完整 200 米自由泳演示报告</RouterLink>
          <span>演示报告包含 9 个模块、关键帧、三次转身、划频、训练建议和打印导出。</span>
        </div>
        <footer><button @click="goToStep(5)">上一步</button></footer>
      </section>
    </section>
  </div>
</template>
