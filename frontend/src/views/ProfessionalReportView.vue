<script setup lang="ts">
import { ArrowLeft, CircleAlert, LogOut, Printer } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { authenticatedApiFetch, logoutProfessional } from '../lib/audit'

const route = useRoute()
const router = useRouter()
const report = ref<any>()
const error = ref('')

const phaseLabels: Record<string, string> = {
  start: '出发',
  clean_swim: '途中游',
  turn: '转身',
  finish: '到边',
}
const strokeLabels: Record<string, string> = {
  freestyle: '自由泳',
  backstroke: '仰泳',
  breaststroke: '蛙泳',
  butterfly: '蝶泳',
}
const annotationTask = computed(() => report.value?.annotation?.task ?? {})
const annotationVideo = computed(() => report.value?.annotation?.video ?? {})
const metrics = computed(() => report.value?.annotation?.metrics ?? [])
const corrections = computed(() => report.value?.annotation?.review?.corrections ?? [])
const confirmedPoseFrames = computed(
  () => report.value?.annotation?.review?.confirmed_pose_frame_indices ?? [],
)
const measurableEvents = computed(() =>
  (report.value?.events ?? []).filter((event: any) => event.frame_index != null),
)
const unavailableEvents = computed(() =>
  (report.value?.events ?? []).filter((event: any) => event.frame_index == null),
)
const readyMetrics = computed(() => metrics.value.filter((metric: any) => metric.value != null))
const evidenceRoleLabels: Record<string, string> = {
  start_entry: '出发入水',
  clean_swim: '途中游',
  turn: '到边 / 转身',
  finish_sprint: '最后冲刺',
  other: '其他证据',
}
const evidenceRoleOrder = ['start_entry', 'clean_swim', 'turn', 'finish_sprint', 'other']
const orderedEvidence = computed(() =>
  [...(report.value?.evidence ?? [])].sort(
    (left: any, right: any) =>
      evidenceRoleOrder.indexOf(left.role) - evidenceRoleOrder.indexOf(right.role),
  ),
)
const metricLabels: Record<string, string> = {
  split_time: '关键距离累计时间',
  start_15m_time: '出发 15 米时间',
  race_gate_split_time: '关键距离节点时间',
  mean_velocity: '平均速度',
  stroke_rate: '划频',
  stroke_count: '完整划水周期数',
  stroke_length: '每周期游进距离',
  stroke_index: '划水指数',
  cycle_cv: '划水周期变异',
  pacing_cv: '配速变异系数',
  underwater_kick_count: '水下腿次数',
  turn_15m_time: '转身 5 米入 + 10 米出',
  finish_5m_time: '最后 5 米时间',
  finish_15m_time: '最后 15 米时间',
  finish_25m_time: '最后 25 米时间',
  body_incidence_angle_2d: '身体入射角（二维）',
  entry_angle: '入水身体轴角（二维）',
  head_trunk_alignment_2d: '头—躯干对齐角（二维）',
  arm_trunk_angle_2d: '上臂—躯干角（二维）',
  elbow_angle_2d: '肘角（二维）',
  hip_angle_2d: '髋角（二维）',
  knee_angle_2d: '膝角（二维）',
}

function eventName(value: string) {
  return metricLabels[value] ?? value.split('.').slice(-2).join(' · ').replaceAll('_', ' ')
}

function metricValue(metric: any) {
  if (typeof metric.value === 'number') return `${metric.value} ${metric.unit}`
  if (Array.isArray(metric.value)) {
    return metric.value
      .map((item: any) => `${item.distance_m}m：${Number(item.cumulative_time_s).toFixed(3)}s`)
      .join(' / ')
  }
  if (Array.isArray(metric.value?.samples)) {
    return metric.value.samples
      .map(
        (sample: any) =>
          `${evidenceRoleLabels[sample.role] ?? sample.role} ${sample.side}：${sample.degrees}°`,
      )
      .join(' / ')
  }
  return '—'
}

function formatTime(timestampMs: number | null) {
  return timestampMs == null ? '—' : `${(timestampMs / 1000).toFixed(3)} 秒`
}

async function loadReport() {
  try {
    const response = await authenticatedApiFetch(
      `professional-reports/${String(route.params.reportId)}/`,
    )
    report.value = await response.json()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '报告读取失败。'
  }
}

async function signOut() {
  await logoutProfessional()
  await router.replace('/professional/login')
}

function printReport() {
  window.print()
}

onMounted(loadReport)
</script>

<template>
  <div class="professional-report-page">
    <nav class="professional-toolbar">
      <RouterLink to="/professional/workbench"><ArrowLeft :size="16" />返回工作台</RouterLink>
      <span>已复核报告 · {{ report?.report_id ?? '读取中' }}</span>
      <div><button type="button" @click="printReport"><Printer :size="16" />打印 / 导出 PDF</button><button type="button" @click="signOut"><LogOut :size="16" />退出</button></div>
    </nav>

    <main v-if="report" id="professional-report-document" class="technical-report-document">
      <section class="technical-report-page report-page-cover">
        <header class="technical-page-header">
          <div class="technical-report-brand"><BrandMark /><div><strong>TOPSWIM LAB</strong><small>SWIMMING PERFORMANCE EVIDENCE REPORT</small></div></div>
          <span>{{ report.context.test_protocol || '单机位视频技术复核' }}</span>
        </header>
        <div class="report-cover-grid">
          <div class="report-cover-copy">
            <p>专业人员复核报告 · {{ report.is_partial ? '部分报告' : '完整报告' }}</p>
            <h1>{{ report.context.report_title || '游泳专项技术分析' }}</h1>
            <h2>{{ report.athlete.name }}</h2>
            <div class="report-cover-tags">
              <span>{{ strokeLabels[annotationTask.stroke] || annotationTask.stroke }}</span>
              <span>{{ report.context.distance_m }} 米</span>
              <span>{{ report.context.course_type }}</span>
              <span>{{ phaseLabels[annotationTask.phase] || annotationTask.phase }}</span>
            </div>
          </div>
          <figure class="report-cover-evidence">
            <img :src="orderedEvidence[0]?.image_url" :alt="orderedEvidence[0]?.caption" />
            <figcaption><span>{{ evidenceRoleLabels[orderedEvidence[0]?.role] || '专家选取证据' }}</span><strong>{{ orderedEvidence[0]?.caption }}</strong><small>第 {{ orderedEvidence[0]?.frame_index }} 帧 · {{ formatTime(orderedEvidence[0]?.timestamp_ms) }}</small></figcaption>
          </figure>
        </div>
        <div class="report-kpi-strip">
          <article><small>数据质量</small><strong>{{ Math.round(report.data_quality_score) }}</strong><span>/ 100</span></article>
          <article><small>已复核事件</small><strong>{{ measurableEvents.length }}</strong><span>个</span></article>
          <article><small>关键帧证据</small><strong>{{ orderedEvidence.length }}</strong><span>张</span></article>
          <article><small>人工修正</small><strong>{{ corrections.length }}</strong><span>条</span></article>
        </div>
        <div class="report-executive-summary">
          <strong>专家结论</strong>
          <p>{{ report.expert.summary || '已完成事件与关键点复核；请由报告审核人补充专项技术结论。' }}</p>
        </div>
        <footer class="technical-page-footer"><span>报告 {{ report.report_id }}</span><span>模板 {{ report.template_version }}</span><span>01 / 04</span></footer>
      </section>

      <section class="technical-report-page">
        <header class="technical-page-header">
          <div><strong>关键帧证据与动作序列</strong><small>KEY FRAME EVIDENCE &amp; SEQUENCE</small></div>
          <span>{{ orderedEvidence.length }} 张人工选取关键帧</span>
        </header>
        <div class="technical-page-body evidence-report-body">
          <div class="evidence-comparison-grid">
            <article v-for="(frame, index) in orderedEvidence.slice(0, 3)" :key="frame.id">
              <header><span>{{ String(Number(index) + 1).padStart(2, '0') }}</span><strong>{{ evidenceRoleLabels[frame.role] || frame.caption }}</strong></header>
              <img :src="frame.image_url" :alt="frame.caption" />
              <div><strong>第 {{ frame.frame_index }} 帧</strong><span>{{ frame.includes_pose_overlay ? '已确认二维骨架' : '原始画面' }} · {{ formatTime(frame.timestamp_ms) }}</span></div>
              <p>{{ frame.limitation_note }}</p>
            </article>
          </div>
          <div v-if="orderedEvidence.length > 3" class="evidence-thumbnail-strip">
            <article v-for="frame in orderedEvidence.slice(3)" :key="frame.id"><img :src="frame.image_url" :alt="frame.caption" /><span>{{ evidenceRoleLabels[frame.role] || frame.caption }}</span></article>
          </div>
          <aside class="report-key-findings">
            <h3>关键发现</h3>
            <article v-for="finding in report.findings" :key="finding.priority"><span>{{ finding.priority }}</span><div><strong>{{ finding.title }}</strong><p>{{ finding.finding }}</p></div></article>
            <article v-if="!report.findings.length"><span>1</span><div><strong>证据已经专家复核</strong><p>所有入选关键帧均来自原视频，并保留帧号和时间戳。</p></div></article>
            <article><span>2</span><div><strong>二维证据边界</strong><p>不把单机位画面表述为三维真实关节角、肌肉负荷或水动力。</p></div></article>
          </aside>
        </div>
        <footer class="technical-page-footer"><span>{{ report.athlete.name }} · {{ report.context.report_title }}</span><span>关键帧均为直接观察</span><span>02 / 04</span></footer>
      </section>

      <section class="technical-report-page">
        <header class="technical-page-header">
          <div><strong>事件时间线与指标成立条件</strong><small>REVIEWED EVENTS &amp; MEASUREMENT GATES</small></div>
          <span>标注规范 1.1 · 人工复核</span>
        </header>
        <div class="technical-page-body report-audit-grid">
          <section class="report-event-panel">
            <h3>已确认事件</h3>
            <div class="report-event-timeline">
              <article v-for="event in measurableEvents" :key="`${event.event_type}-${event.occurrence}`">
                <span></span><strong>{{ eventName(event.event_type) }}</strong><time>{{ formatTime(event.timestamp_ms) }}</time><small>第 {{ event.frame_index }} 帧 · {{ event.manually_corrected ? '人工确认' : '模型候选' }}</small>
              </article>
            </div>
          </section>
          <section class="report-metric-panel">
            <h3>指标输出</h3>
            <article v-for="metric in readyMetrics" :key="metric.metric_id"><div><strong>{{ eventName(metric.metric_id) }}</strong><span>{{ metric.status }}</span></div><p>{{ metricValue(metric) }}</p><small>{{ metric.reason }}</small></article>
            <article v-if="!readyMetrics.length" class="not-measurable-card"><CircleAlert :size="20" /><div><strong>本段没有满足条件的数值指标</strong><p>报告保留事件与二维关键帧，不补造距离、速度、三维角度或受力。</p></div></article>
          </section>
          <aside class="report-not-measurable-panel">
            <h3>不可测量 / 限制</h3>
            <article v-for="event in unavailableEvents" :key="`${event.event_type}-${event.occurrence}`"><strong>{{ eventName(event.event_type) }}</strong><p>{{ event.limitation_note || '当前画面条件不满足。' }}</p></article>
            <article><strong>原始预测不可变</strong><p>本报告读取的标注快照哈希为 {{ report.annotation.review?.model_version || 'manual' }}；所有人工修改以追加记录保存。</p></article>
          </aside>
        </div>
        <footer class="technical-page-footer"><span>视频 {{ annotationVideo.width }}×{{ annotationVideo.height }} · {{ annotationVideo.fps }} fps</span><span>确认关键点 {{ confirmedPoseFrames.length }} 帧</span><span>03 / 04</span></footer>
      </section>

      <section class="technical-report-page">
        <header class="technical-page-header">
          <div><strong>技术总结与训练复测方向</strong><small>TECHNICAL SUMMARY &amp; RETEST PRIORITIES</small></div>
          <span>专业人员确认内容</span>
        </header>
        <div class="technical-page-body report-training-body">
          <section class="report-priority-summary">
            <p class="eyebrow">优先改进方向</p>
            <h2>{{ report.expert.training_focus || '待教练结合训练目标确认' }}</h2>
            <p>{{ report.expert.summary || '本报告完成了可复核证据整理，不以自动文字替代专业人员判断。' }}</p>
            <div class="report-evidence-stats"><article><strong>{{ measurableEvents.length }}</strong><span>确认事件</span></article><article><strong>{{ confirmedPoseFrames.length }}</strong><span>确认姿态帧</span></article><article><strong>{{ unavailableEvents.length }}</strong><span>不可测量项</span></article></div>
          </section>
          <section class="report-training-cards">
            <article v-for="item in report.recommendations" :key="item.priority">
              <header><span>{{ item.priority }}</span><strong>{{ item.problem }}</strong></header>
              <dl><div><dt>训练任务</dt><dd>{{ item.training_task }}</dd></div><div><dt>量化目标</dt><dd>{{ item.measurable_target }}</dd></div><div><dt>复测协议</dt><dd>{{ item.retest_protocol }}</dd></div><div><dt>成功标准</dt><dd>{{ item.success_criterion }}</dd></div></dl>
            </article>
            <article v-if="!report.recommendations.length"><header><span>1</span><strong>训练建议待补充</strong></header><p>系统不会根据单机位画面自动生成未经专家确认的因果结论。请返回工作台填写训练任务与复测标准后生成新版本。</p></article>
          </section>
          <section class="report-method-boundary">
            <strong>方法与边界</strong>
            <p>智能系统只提出候选；事件帧、关键点和报告关键帧由专业人员最终确认。二维视频仅用于画面平面内的可见动作证据。遮挡、折射、帧率或标定不足时输出不可测量，不推断不可见关节、三维角度、真实受力或医学诊断。</p>
          </section>
        </div>
        <footer class="technical-page-footer"><span>公式 {{ report.formula_bundle_version }}</span><span>审核状态 {{ report.status }}</span><span>04 / 04</span></footer>
      </section>
    </main>

    <div v-else class="professional-report-error"><CircleAlert :size="24" /><p>{{ error || '正在读取报告…' }}</p></div>
  </div>
</template>
