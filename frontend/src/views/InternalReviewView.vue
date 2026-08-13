<script setup lang="ts">
import { ClipboardCheck, FileOutput, LogOut, ScanSearch, Upload } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import AnalysisWorkbench from '../components/AnalysisWorkbench.vue'
import { auditState, authenticatedApiFetch, getProfessionalSession, logoutProfessional } from '../lib/audit'

const router = useRouter()

const domain = ref<'performance' | 'technique'>('performance')
type ReviewTask = {
  task_id: string
  athlete_group_id: string
  split: 'train' | 'validation' | 'test'
  analysis_domain: 'performance' | 'technique'
  source_path: string
  camera_domain: 'surface_side' | 'surface_overhead' | 'underwater_side' | 'unknown'
  distance_m: number
  fps: number
  queue_status: string
}
type ReviewQueue = {
  queue_version: string
  facts: {
    data_rights_confirmed: boolean
    athlete_consent_confirmed: boolean
    playback_speed_factor: number
  }
  cohort: {
    group_count: number
    video_task_count: number
    split_group_counts: Record<string, number>
  }
  tasks: ReviewTask[]
}
type PublicSubmission = {
  submission_id: string
  receipt_code: string
  submitter_name: string
  contact: string
  athlete_alias: string
  event_name: string
  stroke: string
  race_distance_m: number | null
  service_scope: 'performance' | 'technique' | 'both'
  notes: string
  training_opt_in: boolean
  created_at: string
  video_id: number
  video_uuid: string
  filename: string
  fps: number
  camera_view: string
  course: string
  latest_status: { status: string; label: string } | null
  capture_setup: 'single_surface' | 'dual_grandstand'
  sync_method: 'visual_flash' | 'start_signal' | 'manual_event'
  secondary_video_id: number | null
  secondary_video_uuid: string | null
  secondary_filename: string | null
  secondary_fps: number | null
  secondary_camera_view: string | null
}

const queue = ref<ReviewQueue>()
const publicSubmissions = ref<PublicSubmission[]>([])
const publicQueueState = ref<'loading' | 'ready' | 'error'>('loading')
const publicQueueError = ref('')
const activeSubmissionId = ref('')
const activeTaskId = ref('')
const queueMessage = ref('可导入本机生成的复核队列；文件只在当前浏览器会话读取。')
const visibleTasks = computed(() =>
  (queue.value?.tasks ?? []).filter((task) => task.analysis_domain === domain.value),
)
const activeTask = computed(() =>
  visibleTasks.value.find((task) => task.task_id === activeTaskId.value) ?? visibleTasks.value[0],
)
const activeSubmission = computed(() =>
  publicSubmissions.value.find((item) => item.submission_id === activeSubmissionId.value),
)
const filename = (path: string) => path.split(/[\\/]/).pop() ?? path
const workbenchTask = computed(() => {
  const submission = activeSubmission.value
  if (submission) {
    const allowedViews = ['side', 'oblique', 'overhead', 'underwater_side', 'unknown'] as const
    const cameraView = allowedViews.includes(submission.camera_view as (typeof allowedViews)[number])
      ? (submission.camera_view as (typeof allowedViews)[number])
      : 'unknown'
    return {
      taskId: submission.submission_id,
      athleteGroupId: submission.athlete_alias || submission.receipt_code,
      expectedFilename: submission.filename,
      split: (submission.training_opt_in ? 'train' : 'validation') as 'train' | 'validation',
      fps: submission.fps,
      cameraView,
      distanceM: submission.race_distance_m ?? 0,
      videoRecordId: submission.video_id,
      videoUuid: submission.video_uuid,
      submissionId: submission.submission_id,
      remoteVideoPath: `professional-submissions/${submission.submission_id}/video/`,
      secondaryRemoteVideoPath: submission.secondary_video_id
        ? `professional-submissions/${submission.submission_id}/video/secondary/`
        : undefined,
      secondaryExpectedFilename: submission.secondary_filename ?? undefined,
      secondaryFps: submission.secondary_fps ?? undefined,
      secondaryCameraView: submission.secondary_camera_view ?? undefined,
      syncMethod: submission.sync_method,
    }
  }
  const task = activeTask.value
  if (!task) return undefined
  const cameraView: 'side' | 'oblique' | 'overhead' | 'underwater_side' | 'unknown' =
    task.camera_domain === 'surface_side'
      ? 'side'
      : task.camera_domain === 'surface_overhead'
        ? 'overhead'
        : task.camera_domain === 'underwater_side'
          ? 'underwater_side'
          : 'unknown'
  return {
    taskId: task.task_id,
    athleteGroupId: task.athlete_group_id,
    expectedFilename: filename(task.source_path),
    split: task.split,
    fps: task.fps,
    cameraView,
    distanceM: task.distance_m,
  }
})

async function loadPublicSubmissions() {
  publicQueueState.value = 'loading'
  publicQueueError.value = ''
  try {
    const response = await authenticatedApiFetch('professional-submissions/')
    publicSubmissions.value = await response.json()
    publicQueueState.value = 'ready'
  } catch (error) {
    publicQueueState.value = 'error'
    publicQueueError.value = error instanceof Error ? error.message : '公众任务队列读取失败。'
  }
}

function selectSubmission(submission: PublicSubmission) {
  activeSubmissionId.value = submission.submission_id
  activeTaskId.value = ''
  domain.value = submission.service_scope === 'technique' ? 'technique' : 'performance'
}

async function importQueue(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  try {
    const parsed = JSON.parse(await file.text()) as ReviewQueue
    if (!Array.isArray(parsed.tasks) || !parsed.tasks.length) {
      throw new Error('复核队列中没有任务。')
    }
    if (
      !parsed.facts?.data_rights_confirmed ||
      !parsed.facts?.athlete_consent_confirmed ||
      parsed.facts?.playback_speed_factor !== 1
    ) {
      throw new Error('队列未同时确认本人许可、数据使用权和 1.0 播放速率。')
    }
    queue.value = parsed
    activeSubmissionId.value = ''
    domain.value = 'performance'
    activeTaskId.value =
      parsed.tasks.find(
        (task) => task.analysis_domain === 'performance' && task.split === 'train',
      )?.task_id ?? parsed.tasks[0].task_id
    queueMessage.value = `已载入 ${parsed.cohort.group_count} 个视频组、${parsed.cohort.video_task_count} 个复核任务。`
  } catch (error) {
    queue.value = undefined
    activeTaskId.value = ''
    queueMessage.value = error instanceof Error ? error.message : '复核队列读取失败。'
  }
}

function setDomain(nextDomain: 'performance' | 'technique') {
  domain.value = nextDomain
  activeTaskId.value =
    queue.value?.tasks.find(
      (task) => task.analysis_domain === nextDomain && task.split === 'train',
    )?.task_id ?? ''
}

async function signOut() {
  await logoutProfessional()
  await router.replace('/professional/login')
}

onMounted(async () => {
  await getProfessionalSession()
  await loadPublicSubmissions()
})
</script>

<template>
  <div class="page internal-review-page">
    <header class="professional-app-header">
      <div><BrandMark /><span><strong>TOPSWIM LAB</strong><small>专业报告工作台</small></span></div>
      <nav><RouterLink to="/professional/pilot-guide">试点速查</RouterLink><span>{{ auditState.username || '专业人员' }}</span><button type="button" @click="signOut"><LogOut :size="15" />退出</button></nav>
    </header>
    <section class="professional-workbench-intro">
      <div><p class="eyebrow">PROFESSIONAL WORKFLOW</p><h1>从视频到可复核报告</h1><p>先用低成本模型提出候选，再由专业人员确认事件、二维关键点和入选关键帧。报告只读取已复核数据。</p></div>
      <ol>
        <li><Upload :size="18" /><span><strong>01 上传</strong><small>本地预览，主动保存</small></span></li>
        <li><ScanSearch :size="18" /><span><strong>02 标点</strong><small>模型候选 + 人工修正</small></span></li>
        <li><ClipboardCheck :size="18" /><span><strong>03 复核</strong><small>状态与修正追加保存</small></span></li>
        <li><FileOutput :size="18" /><span><strong>04 报告</strong><small>关键帧 + 固定模板</small></span></li>
      </ol>
    </section>
    <section class="section analysis-tool-section">
      <div class="container">
        <section class="public-review-queue">
          <header>
            <div><small>公众服务渠道</small><strong>网站视频提交队列</strong></div>
            <button type="button" @click="loadPublicSubmissions">刷新队列</button>
          </header>
          <p v-if="publicQueueState === 'loading'">正在读取只对专业账号开放的客户任务……</p>
          <p v-else-if="publicQueueState === 'error'">{{ publicQueueError }}</p>
          <p v-else-if="!publicSubmissions.length">尚无公众提交。新任务会连同视频信息、许可和联系方式显示在这里。</p>
          <div v-else class="public-review-list">
            <button
              v-for="submission in publicSubmissions"
              :key="submission.submission_id"
              :class="{ active: activeSubmissionId === submission.submission_id }"
              type="button"
              @click="selectSubmission(submission)"
            >
              <span><strong>{{ submission.athlete_alias || submission.receipt_code }}</strong><em>{{ submission.latest_status?.label || '已提交' }}</em></span>
              <small>{{ submission.stroke }} · {{ submission.race_distance_m || '未填' }} 米 · {{ submission.capture_setup === 'dual_grandstand' ? '水上双机位' : submission.camera_view }}</small>
              <p>{{ submission.filename }}<template v-if="submission.secondary_filename"> + {{ submission.secondary_filename }}</template> · {{ submission.contact }}</p>
            </button>
          </div>
          <aside v-if="activeSubmission">
            <strong>{{ activeSubmission.event_name || '未填写赛事名称' }}</strong>
            <span>{{ activeSubmission.submitter_name }} · {{ activeSubmission.contact }}</span>
            <p>{{ activeSubmission.notes || '无补充说明' }}</p>
            <em v-if="activeSubmission.secondary_filename">同步：{{ activeSubmission.sync_method }} · A 机位为标注事实源，B 机位用于交叉复核</em>
            <em>{{ activeSubmission.training_opt_in ? '已单独授权去标识化训练使用' : '仅用于本次报告服务，不进入训练集' }}</em>
          </aside>
        </section>
        <section class="review-queue-panel">
          <header>
            <div><small>批量任务（可选）</small><strong>导入赛事 / 训练复核队列</strong></div>
            <label>选择 review_queue_v1.json<input type="file" accept="application/json,.json" @change="importQueue" /></label>
          </header>
          <p>{{ queueMessage }} 不导入队列也可以直接在下方创建单条任务。</p>
          <div v-if="queue" class="review-queue-summary">
            <span>{{ queue.cohort.group_count }} 个视频组</span>
            <span>{{ queue.cohort.video_task_count }} 个任务</span>
            <span>训练 {{ queue.cohort.split_group_counts.train ?? 0 }} 组</span>
            <span>验证 {{ queue.cohort.split_group_counts.validation ?? 0 }} 组</span>
            <span>测试 {{ queue.cohort.split_group_counts.test ?? 0 }} 组</span>
          </div>
          <div v-if="queue" class="review-queue-list">
            <button
              v-for="task in visibleTasks"
              :key="task.task_id"
              :class="{ active: activeTask?.task_id === task.task_id }"
              type="button"
              @click="activeTaskId = task.task_id"
            >
              <strong>{{ filename(task.source_path) }}</strong>
              <span>{{ task.split }} · {{ task.camera_domain }} · {{ task.distance_m }} 米</span>
            </button>
          </div>
        </section>
        <div class="internal-domain-tabs">
          <button :class="{ active: domain === 'performance' }" @click="setDomain('performance')">运动表现事件复核</button>
          <button :class="{ active: domain === 'technique' }" @click="setDomain('technique')">专项关键点复核</button>
        </div>
        <AnalysisWorkbench
          v-if="domain === 'performance'"
          :key="activeSubmission?.submission_id ?? activeTask?.task_id ?? 'performance'"
          domain="performance"
          initial-phase="start"
          :queue-task="workbenchTask"
        />
        <AnalysisWorkbench
          v-else
          :key="activeSubmission?.submission_id ?? activeTask?.task_id ?? 'technique'"
          domain="technique"
          initial-phase="clean_swim"
          :queue-task="workbenchTask"
        />
      </div>
    </section>
  </div>
</template>
