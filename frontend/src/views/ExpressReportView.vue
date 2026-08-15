<script setup lang="ts">
import { ArrowLeft, CircleAlert, Printer } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { getExpressReport, type ExpressEvent, type ExpressReport } from '../lib/expressReport'

const storedReport = getExpressReport()
const report = computed(() => storedReport?.version === 2 ? storedReport as ExpressReport : undefined)

const eventRows = computed(() => report.value?.events.filter((event) => event.status !== 'pending') ?? [])
const unavailableEvents = computed(() => report.value?.events.filter((event) => event.status === 'not_measurable') ?? [])
const finishVideoTime = computed(() => {
  if (!report.value || report.value.signalTimestampMs == null) return null
  const finish = report.value.events.find((event) => event.distanceM === report.value!.task.distanceM && event.status === 'measured')
  if (finish?.timestampMs == null) return null
  return (finish.timestampMs - report.value.signalTimestampMs) / 1000
})
const roleLabels: Record<string, string> = {
  start: '出发脚蹬离',
  entry: '手指入水',
  breakout: '出发后出水',
  mid_race: '途中游',
  final_sprint: '最后 15 米',
  finish: '到边',
}

function formatClock(milliseconds?: number | null) {
  if (milliseconds == null) return '未记录'
  const totalSeconds = milliseconds / 1000
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds - minutes * 60
  return minutes ? `${minutes}:${seconds.toFixed(3).padStart(6, '0')}` : `${seconds.toFixed(3)} s`
}

function formatRaceTime(seconds?: number | null) {
  if (seconds == null) return '未计算'
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds - minutes * 60
  return minutes ? `${minutes}:${remainder.toFixed(2).padStart(5, '0')}` : `${remainder.toFixed(2)} s`
}

function cumulativeTime(event: ExpressEvent) {
  if (!report.value || event.timestampMs == null || report.value.signalTimestampMs == null) return '未计算'
  return formatRaceTime(Math.max(0, (event.timestampMs - report.value.signalTimestampMs) / 1000))
}

function paceChange(split: ExpressReport['splits'][number], index: number) {
  if (split.speedMps == null) return { label: '未计算', className: 'baseline' }
  if (index === 0 || split.deltaSpeedMps == null) return { label: '基准', className: 'baseline' }
  if (Math.abs(split.deltaSpeedMps) < 0.005) return { label: '0.00 m/s', className: 'steady' }
  return {
    label: `${split.deltaSpeedMps > 0 ? '+' : ''}${split.deltaSpeedMps.toFixed(2)} m/s`,
    className: split.deltaSpeedMps > 0 ? 'faster' : 'slower',
  }
}

function poseLabel(status: string) {
  return status === 'model' ? '二维骨架候选' : '未识别到可靠骨架'
}

function printReport() {
  window.print()
}
</script>

<template>
  <div class="professional-report-page express-report-shell">
    <nav class="professional-toolbar">
      <RouterLink to="/express"><ArrowLeft :size="16" />返回标点系统</RouterLink>
      <span>本地临时报告 · 刷新后不可恢复</span>
      <button type="button" @click="printReport"><Printer :size="16" />打印 / 另存为 PDF</button>
    </nav>

    <main v-if="report" id="professional-report-document" class="technical-report-document express-science-report">
      <section class="technical-report-page express-report-overview">
        <header class="technical-page-header">
          <div class="technical-report-brand"><BrandMark /><div><strong>TOPSWIM LAB</strong><small>SWIMMING PERFORMANCE EVIDENCE REPORT</small></div></div>
          <span>人工标点 · 本地生成</span>
        </header>
        <div class="express-overview-body">
          <section class="express-report-title">
            <p>比赛过程分析</p>
            <h1>{{ report.task.strokeLabel }} {{ report.task.distanceM }} 米</h1>
            <dl>
              <div><dt>比赛成绩</dt><dd>{{ formatRaceTime(report.task.raceResultS) }}</dd></div>
              <div><dt>出发反应</dt><dd>{{ report.task.reactionTimeS.toFixed(2) }} s</dd></div>
              <div><dt>视频标点成绩</dt><dd>{{ formatRaceTime(finishVideoTime) }}</dd></div>
              <div><dt>水下腿次数</dt><dd>{{ report.swimMetrics.underwaterKickCount ?? '未记录' }}{{ report.swimMetrics.underwaterKickCount != null ? ' 次' : '' }}</dd></div>
            </dl>
          </section>
          <figure v-if="report.evidence[0]" class="express-hero-evidence">
            <img :src="report.evidence[0].imageDataUrl" :alt="report.evidence[0].label" />
            <figcaption><span>{{ roleLabels[report.evidence[0].role || ''] || '关键帧' }}</span><strong>{{ report.evidence[0].label }}</strong><small>视频时间 {{ formatClock(report.evidence[0].timestampMs) }}</small></figcaption>
          </figure>
          <div v-else class="express-hero-empty">本次未选择报告关键帧</div>
        </div>
        <section class="express-finding-strip">
          <header><strong>可复核发现</strong><small>只陈述由时间标点直接得到的结果</small></header>
          <ol><li v-for="finding in report.findings.slice(0, 3)" :key="finding">{{ finding }}</li></ol>
        </section>
        <section class="express-method-line">
          <div><strong>证据链口径</strong><p>原视频时间戳 → 人工确认事件 → 分段用时与配速 → 人工录入划水次数 → 派生划水频率。</p></div>
          <dl>
            <div v-for="section in report.swimMetrics.sections" :key="section.key"><dt>{{ section.key === 'first_50' ? (report.task.distanceM === 50 ? '50 米划频' : '前 50 划频') : '最后 50 划频' }}</dt><dd>{{ section.strokeRateSpm != null ? `${section.strokeRateSpm.toFixed(1)} 次/min` : '未计算' }}</dd></div>
          </dl>
        </section>
        <footer class="technical-page-footer"><span>报告 {{ report.reportId.slice(0, 8) }}</span><span>{{ report.task.videoName }}</span><span>01 / 03</span></footer>
      </section>

      <section class="technical-report-page express-timeline-page">
        <header class="technical-page-header"><div><strong>分段时间与事件链</strong><small>SPLITS &amp; REVIEWED EVENT CHAIN</small></div><span>{{ report.task.strokeLabel }} {{ report.task.distanceM }} 米</span></header>
        <div class="express-timeline-body">
          <section class="express-split-table">
            <header><strong>距离分段</strong><span>{{ report.splits.length }} 个可计算分段</span></header>
            <table>
              <thead><tr><th>区间</th><th>分段用时</th><th>平均配速</th><th>较上一段</th><th>累计成绩</th></tr></thead>
              <tbody>
                <tr v-for="(split, index) in report.splits" :key="split.label">
                  <td>{{ split.label }}</td>
                  <td>{{ split.splitTimeS.toFixed(2) }} s</td>
                  <td>{{ split.speedMps != null ? `${split.speedMps.toFixed(2)} m/s` : '未计算' }}</td>
                  <td><span class="pace-change" :class="paceChange(split, index).className">{{ paceChange(split, index).label }}</span></td>
                  <td>{{ formatRaceTime(split.cumulativeTimeS) }}</td>
                </tr>
                <tr v-if="!report.splits.length"><td colspan="5">未标注脚蹬离或距离节点，暂不可计算。</td></tr>
              </tbody>
            </table>
          </section>
          <section class="express-event-chain">
            <header><strong>事件记录</strong><span>视频时间 / 比赛累计时间</span></header>
            <ol>
              <li v-for="event in eventRows" :key="event.id" :class="event.status">
                <i></i>
                <div><strong>{{ event.label }}</strong><small>{{ event.group }} · {{ event.description }}</small></div>
                <time v-if="event.status === 'measured'"><b>{{ formatClock(event.timestampMs) }}</b><span>{{ cumulativeTime(event) }}</span></time>
                <time v-else><b>不可测量</b><span>不参与计算</span></time>
              </li>
            </ol>
          </section>
        </div>
        <footer class="technical-page-footer"><span>时间保留至 0.01 秒展示</span><span>{{ unavailableEvents.length }} 个不可测量点</span><span>02 / 03</span></footer>
      </section>

      <section class="technical-report-page express-evidence-page">
        <header class="technical-page-header"><div><strong>关键帧证据与专业意见</strong><small>KEY FRAMES, REVIEW NOTES &amp; BOUNDARIES</small></div><span>只使用人工选取画面</span></header>
        <div class="express-evidence-body">
          <section class="express-frame-grid">
            <figure v-for="frame in report.evidence.slice(0, 8)" :key="frame.id">
              <img :src="frame.imageDataUrl" :alt="frame.label" />
              <figcaption><strong>{{ roleLabels[frame.role || ''] || '关键帧' }}</strong><span>{{ frame.label }}</span><small>{{ formatClock(frame.timestampMs) }} · {{ poseLabel(frame.poseStatus) }}</small></figcaption>
            </figure>
            <div v-if="!report.evidence.length" class="express-no-evidence">未选择关键帧。报告仍保留已标注的时间数据。</div>
          </section>
          <aside class="express-review-notes">
            <section class="express-stroke-evidence">
              <h2>划水数据</h2>
              <dl>
                <div v-for="section in report.swimMetrics.sections" :key="section.key"><dt>{{ section.key === 'first_50' ? (report.task.distanceM === 50 ? '50 米' : '前 50 米') : '最后 50 米' }}</dt><dd>{{ section.strokeCount ?? '未记录' }}{{ section.strokeCount != null ? ' 次' : '' }} / {{ section.strokeRateSpm != null ? `${section.strokeRateSpm.toFixed(1)} 次/min` : '频率未计算' }}</dd></div>
                <div><dt>出发后水下腿</dt><dd>{{ report.swimMetrics.underwaterKickCount ?? '未记录' }}{{ report.swimMetrics.underwaterKickCount != null ? ' 次' : '' }}</dd></div>
              </dl>
            </section>
            <section>
              <h2>专业结论</h2>
              <p>{{ report.expert.conclusion || '本次未填写。请由专业人员结合原视频、现场条件和运动员背景完成解释。' }}</p>
            </section>
            <section>
              <h2>训练建议</h2>
              <p>{{ report.expert.trainingAdvice || '本次未填写。平台不会根据单一时间点自动生成技术归因。' }}</p>
            </section>
            <section class="express-boundary-note">
              <h2>证据边界</h2>
              <ul>
                <li>语言模型不决定事件帧或最终数值。</li>
                <li>看不清的画面保留为不可测量，不补造数据。</li>
                <li>本报告未进行泳池距离标定，不输出像素推算距离或三维关节角。</li>
                <li>0.02 秒按钮仅用于播放器定位，不代表原视频帧率。</li>
              </ul>
            </section>
          </aside>
        </div>
        <footer class="technical-page-footer"><span>{{ new Date(report.generatedAt).toLocaleString('zh-CN') }}</span><span>本地生成 · 未入库</span><span>03 / 03</span></footer>
      </section>
    </main>

    <div v-else class="professional-report-error"><CircleAlert :size="24" /><p>临时报告不存在或格式已过期。请返回工作台重新标点并生成。</p><RouterLink to="/express">返回工作台</RouterLink></div>
  </div>
</template>
