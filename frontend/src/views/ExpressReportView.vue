<script setup lang="ts">
import { ArrowLeft, CircleAlert, Printer } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { getExpressReport } from '../lib/expressReport'

const report = getExpressReport()
const annotation = computed(() => report?.annotation ?? {})
const reviewedEvents = computed(() =>
  (annotation.value.events ?? []).filter(
    (event: any) => event.status !== 'not_measurable' && event.representative_frame != null,
  ),
)
const readyMetrics = computed(() =>
  (annotation.value.metrics ?? []).filter((metric: any) => metric.value != null),
)
const unavailableCount = computed(() =>
  (annotation.value.events ?? []).filter((event: any) => event.status === 'not_measurable').length,
)
const evidence = computed(() => report?.evidence ?? [])
const roleLabels: Record<string, string> = {
  start_entry: '出发入水',
  clean_swim: '途中游',
  turn: '到边 / 转身',
  finish_sprint: '最后冲刺',
  other: '其他证据',
}
const strokeLabels: Record<string, string> = {
  freestyle: '自由泳',
  backstroke: '仰泳',
  breaststroke: '蛙泳',
  butterfly: '蝶泳',
}

function formatTime(milliseconds: number) {
  return `${(milliseconds / 1000).toFixed(3)} 秒`
}

function eventName(eventId: string) {
  return eventId.split('.').slice(-2).join(' · ').replaceAll('_', ' ')
}

function metricValue(metric: any) {
  if (typeof metric.value === 'number') return `${Number(metric.value).toFixed(3)} ${metric.unit}`
  if (Array.isArray(metric.value)) return metric.value.map((item: any) => `${item.distance_m}m：${Number(item.cumulative_time_s).toFixed(3)}s`).join(' / ')
  if (Array.isArray(metric.value?.samples)) return metric.value.samples.map((item: any) => `${roleLabels[item.role] ?? item.role}：${item.degrees}°`).join(' / ')
  return '—'
}

function printReport() {
  window.print()
}
</script>

<template>
  <div class="professional-report-page">
    <nav class="professional-toolbar">
      <RouterLink to="/express"><ArrowLeft :size="16" />返回本地工作台</RouterLink>
      <span>本地临时报告 · 页面刷新后不可恢复</span>
      <button type="button" @click="printReport"><Printer :size="16" />打印 / 另存为 PDF</button>
    </nav>

    <main v-if="report" id="professional-report-document" class="technical-report-document">
      <section class="technical-report-page report-page-cover">
        <header class="technical-page-header">
          <div class="technical-report-brand"><BrandMark /><div><strong>TOPSWIM LAB</strong><small>EXPRESS EVIDENCE REPORT</small></div></div>
          <span>{{ report.context.testProtocol || '本地视频人工复核' }}</span>
        </header>
        <div class="report-cover-grid">
          <div class="report-cover-copy">
            <p>团队加急版 · 人工确认 · 本地生成</p>
            <h1>{{ report.context.reportTitle || '游泳运动表现分析' }}</h1>
            <h2>{{ report.context.athleteName }}</h2>
            <div class="report-cover-tags">
              <span>{{ strokeLabels[annotation.task?.stroke] || annotation.task?.stroke }}</span>
              <span>{{ report.context.distanceM }} 米</span>
              <span>{{ report.context.courseType }}</span>
              <span>{{ annotation.video?.fps }} fps</span>
            </div>
          </div>
          <figure class="report-cover-evidence">
            <img :src="evidence[0]?.imageDataUrl" :alt="evidence[0]?.caption" />
            <figcaption><span>{{ roleLabels[evidence[0]?.role] || '人工选取证据' }}</span><strong>{{ evidence[0]?.caption }}</strong><small>第 {{ evidence[0]?.frameIndex }} 帧 · {{ formatTime(evidence[0]?.timestampMs) }}</small></figcaption>
          </figure>
        </div>
        <div class="report-kpi-strip">
          <article><small>已确认事件</small><strong>{{ reviewedEvents.length }}</strong><span>个</span></article>
          <article><small>证据关键帧</small><strong>{{ evidence.length }}</strong><span>张</span></article>
          <article><small>可输出指标</small><strong>{{ readyMetrics.length }}</strong><span>项</span></article>
          <article><small>不可测量点</small><strong>{{ unavailableCount }}</strong><span>项</span></article>
        </div>
        <div class="report-executive-summary"><strong>专家结论</strong><p>{{ report.expert.summary || '本报告整理可复核视频证据；具体训练结论待专业人员结合现场情况解释。' }}</p></div>
        <footer class="technical-page-footer"><span>报告 {{ report.reportId.slice(0, 8) }}</span><span>仅存在当前内存</span><span>01 / 03</span></footer>
      </section>

      <section class="technical-report-page">
        <header class="technical-page-header"><div><strong>关键帧证据与人工标点</strong><small>KEY FRAMES &amp; REVIEWED EVENTS</small></div><span>标注规范 1.1</span></header>
        <div class="technical-page-body evidence-report-body">
          <div class="evidence-comparison-grid">
            <article v-for="(frame, index) in evidence.slice(0, 3)" :key="frame.id">
              <header><span>{{ String(index + 1).padStart(2, '0') }}</span><strong>{{ roleLabels[frame.role] || frame.caption }}</strong></header>
              <img :src="frame.imageDataUrl" :alt="frame.caption" />
              <div><strong>第 {{ frame.frameIndex }} 帧</strong><span>{{ frame.includesOverlay ? '二维骨架已叠加' : '原始画面' }}</span></div>
              <p>{{ frame.caption }} · {{ formatTime(frame.timestampMs) }}</p>
            </article>
          </div>
          <div v-if="evidence.length > 3" class="evidence-thumbnail-strip"><article v-for="frame in evidence.slice(3)" :key="frame.id"><img :src="frame.imageDataUrl" :alt="frame.caption" /><span>{{ frame.caption }}</span></article></div>
          <aside class="report-key-findings">
            <h3>人工确认信息</h3>
            <article><span>1</span><div><strong>{{ report.expert.findingTitle || '证据复核' }}</strong><p>{{ report.expert.summary || '关键帧由专业人员从原视频选取。' }}</p></div></article>
            <article><span>2</span><div><strong>二维证据边界</strong><p>单机位画面不表述为三维真实关节角、受力或医学判断。</p></div></article>
            <article><span>3</span><div><strong>临时报告</strong><p>网站不上传或保存视频；导出 PDF 后请自行保管。</p></div></article>
          </aside>
        </div>
        <footer class="technical-page-footer"><span>{{ report.context.athleteName }}</span><span>{{ reviewedEvents.length }} 个确认事件</span><span>02 / 03</span></footer>
      </section>

      <section class="technical-report-page">
        <header class="technical-page-header"><div><strong>指标、训练方向与复测</strong><small>METRICS, TRAINING &amp; RETEST</small></div><span>专业人员确认内容</span></header>
        <div class="technical-page-body report-training-body">
          <section class="report-priority-summary"><p class="eyebrow">优先改进方向</p><h2>{{ report.expert.trainingFocus || '待专业人员确认' }}</h2><p>{{ report.expert.trainingTask || '本次未填写专项训练任务。' }}</p><div class="report-evidence-stats"><article><strong>{{ reviewedEvents.length }}</strong><span>确认事件</span></article><article><strong>{{ readyMetrics.length }}</strong><span>成立指标</span></article><article><strong>{{ evidence.length }}</strong><span>证据帧</span></article></div></section>
          <section class="report-training-cards">
            <article><header><span>1</span><strong>{{ report.expert.trainingFocus || '训练任务' }}</strong></header><dl><div><dt>训练任务</dt><dd>{{ report.expert.trainingTask || '—' }}</dd></div><div><dt>可测量目标</dt><dd>{{ report.expert.measurableTarget || '—' }}</dd></div><div><dt>复测协议</dt><dd>{{ report.expert.retestProtocol || '—' }}</dd></div><div><dt>成功标准</dt><dd>{{ report.expert.successCriterion || '—' }}</dd></div></dl></article>
            <article v-if="readyMetrics.length"><header><span>2</span><strong>满足条件的指标</strong></header><p v-for="metric in readyMetrics.slice(0, 6)" :key="metric.metric_id"><b>{{ eventName(metric.metric_id) }}</b>：{{ metricValue(metric) }}</p></article>
          </section>
          <section class="report-method-boundary"><strong>方法与边界</strong><p>智能系统只提出候选；事件帧、关键点与报告证据均由专业人员最终确认。遮挡、折射、帧率或标定不足时保留为不可测量，不补造数值。</p></section>
        </div>
        <footer class="technical-page-footer"><span>{{ new Date(report.generatedAt).toLocaleString('zh-CN') }}</span><span>本地生成 · 未入库</span><span>03 / 03</span></footer>
      </section>
    </main>

    <div v-else class="professional-report-error"><CircleAlert :size="24" /><p>临时报告已不存在。请返回工作台重新选择视频并生成；网站没有保存任何数据。</p><RouterLink to="/express">返回工作台</RouterLink></div>
  </div>
</template>
