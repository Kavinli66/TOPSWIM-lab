<script setup lang="ts">
import { ArrowLeft, Check, CircleAlert, Printer } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import { publicApiFetch } from '../lib/reportApi'

const report = ref<any>()
const error = ref('')

const sourceLabels: Record<string, string> = {
  official_result: '官方成绩',
  user_input: '用户输入',
  directly_observed: '直接观察',
  model_detected: '模型检测',
  calibrated_estimate: '标定估算',
  derived_metric: '公式推导',
}

onMounted(async () => {
  try {
    report.value = await publicApiFetch('reports/demo')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '演示报告读取失败'
  }
})

function printReport() {
  window.print()
}
</script>

<template>
  <div class="page demo-report-page">
    <div class="report-toolbar container">
      <RouterLink to="/analyze"><ArrowLeft :size="16" />返回分析流程</RouterLink>
      <span>演示数据 · 非真实运动员</span>
      <button type="button" @click="printReport"><Printer :size="16" />打印 / 导出 PDF</button>
    </div>

    <main v-if="report" id="performance-report" class="intelligence-report">
      <header class="report-cover">
        <div>
          <small>TOPSWIM LAB · 表现智能报告</small>
          <h1>{{ report.athlete.name }}</h1>
          <p>男子 · 200 米自由泳 · 50 米池</p>
        </div>
        <div class="report-id">
          <span>报告版本 {{ report.report.version }}</span>
          <strong>数据质量 {{ report.report.data_quality_score }}/100</strong>
          <small>{{ report.report.report_id }}</small>
        </div>
      </header>

      <section class="report-module executive-module">
        <header><span>01</span><div><small>执行摘要</small><h2>当前水平、目标与主要改善空间</h2></div></header>
        <div class="executive-metrics">
          <article><small>当前成绩</small><strong>{{ report.race.current_time }}</strong><span>{{ sourceLabels[report.race.source_type] }}</span></article>
          <article><small>个人最好</small><strong>{{ report.race.personal_best }}</strong><span>用户输入</span></article>
          <article><small>当前水平</small><strong>{{ report.race.current_level }}</strong><span>成绩对照</span></article>
          <article><small>下一目标</small><strong>{{ report.race.target_level }}</strong><span>{{ report.race.official_target_time }}</span></article>
          <article><small>总差距</small><strong>{{ (report.race.gap_ms / 1000).toFixed(2) }} 秒</strong><span>{{ report.race.gap_percent }}%</span></article>
          <article><small>数据质量</small><strong>{{ report.report.data_quality_score }}</strong><span>完整报告</span></article>
        </div>
        <ol class="top-findings">
          <li v-for="finding in report.findings" :key="finding.priority">
            <span>0{{ finding.priority }}</span>
            <div><strong>{{ finding.title }}</strong><p>{{ finding.evidence }}</p></div>
            <em>置信度 {{ Math.round(finding.confidence * 100) }}%</em>
          </li>
        </ol>
        <p class="official-disclaimer">{{ report.race.disclaimer }}</p>
      </section>

      <section class="report-module">
        <header><span>02</span><div><small>比赛时间线</small><h2>每个数值都回到时间戳和来源</h2></div></header>
        <div class="race-timeline">
          <article v-for="event in report.timeline" :key="event.event">
            <span></span><strong>{{ event.event }}</strong><time>{{ (event.timestamp_ms / 1000).toFixed(2) }} 秒</time>
            <small>{{ sourceLabels[event.source_type] }} · {{ Math.round(event.confidence * 100) }}%</small>
          </article>
        </div>
      </section>

      <section class="report-module">
        <header><span>03</span><div><small>分段分析</small><h2>当前 4×50 米与个性化目标</h2></div></header>
        <div class="report-split-table">
          <div><strong>分段</strong><strong>当前</strong><strong>目标</strong><strong>需改善</strong><strong>来源 / 置信度</strong></div>
          <div v-for="split in report.splits" :key="split.index">
            <span>{{ split.distance }}</span><span>{{ split.current }}</span><strong>{{ split.target }}</strong>
            <span>{{ (split.improvement_ms / 1000).toFixed(2) }} 秒</span>
            <small>{{ sourceLabels[split.source_type] }} · {{ Math.round(split.confidence * 100) }}%</small>
          </div>
        </div>
        <p class="ai-split-label">所有目标分段：AI 推荐分段，不属于官方等级标准。目标分段合计严格等于 {{ report.race.official_target_time }}。</p>
      </section>

      <section class="report-module">
        <header><span>04</span><div><small>出发 / 转身 / 破水</small><h2>三次转身的时间损失对比</h2></div></header>
        <div class="turn-grid">
          <article v-for="turn in report.turns" :key="turn.turn">
            <header><strong>第 {{ turn.turn }} 次转身</strong><span>{{ Math.round(turn.confidence * 100) }}%</span></header>
            <dl>
              <div><dt>进壁 5 米</dt><dd>{{ (turn.in_5m_ms / 1000).toFixed(2) }} 秒</dd></div>
              <div><dt>壁上转换</dt><dd>{{ (turn.wall_ms / 1000).toFixed(2) }} 秒</dd></div>
              <div><dt>出壁 10 米</dt><dd>{{ (turn.out_10m_ms / 1000).toFixed(2) }} 秒</dd></div>
            </dl>
          </article>
        </div>
      </section>

      <section class="report-module">
        <header><span>05</span><div><small>划水指标</small><h2>只输出画面条件支持的数据</h2></div></header>
        <div class="stroke-report-grid">
          <article v-for="metric in report.stroke_metrics" :key="metric.segment">
            <small>{{ metric.segment }}</small><strong>{{ metric.stroke_count }} 次</strong>
            <span>平均划频 {{ metric.stroke_rate }} {{ metric.unit }}</span>
            <em>{{ sourceLabels[metric.source_type] }} · {{ Math.round(metric.confidence * 100) }}%</em>
          </article>
        </div>
        <p class="boundary-note"><CircleAlert :size="16" />平均划距和 Stroke Index 只有在稳定距离标定与完整周期同时成立时才输出。</p>
      </section>

      <section class="report-module">
        <header><span>06</span><div><small>等级与表现计划</small><h2>均衡计划与个性化计划使用不同约束</h2></div></header>
        <div class="plan-comparison">
          <article>
            <small>均衡目标计划</small><h3>{{ report.target_plans.balanced.target_time }}</h3>
            <p>{{ report.target_plans.balanced.rationale }}</p>
          </article>
          <article>
            <small>个性化目标计划</small><h3>{{ report.target_plans.personalized.target_time }}</h3>
            <p>{{ report.target_plans.personalized.rationale }}</p>
          </article>
        </div>
      </section>

      <section class="report-module">
        <header><span>07</span><div><small>证据</small><h2>关键帧、来源、置信度与人工修正</h2></div></header>
        <div class="evidence-card-grid">
          <article v-for="frame in report.evidence" :key="frame.id">
            <img v-if="frame.image_url" :src="frame.image_url" :alt="frame.caption" />
            <div>
              <time>{{ (frame.timestamp_ms / 1000).toFixed(2) }} 秒 · 第 {{ frame.frame_index }} 帧</time>
              <strong>{{ frame.caption }}</strong>
              <span>{{ sourceLabels[frame.source_type] }} · 置信度 {{ Math.round(frame.confidence * 100) }}%</span>
              <em v-if="frame.manually_corrected">人工修正；原时间 {{ (frame.before_timestamp_ms / 1000).toFixed(3) }} 秒</em>
            </div>
          </article>
        </div>
      </section>

      <section class="report-module">
        <header><span>08</span><div><small>训练与复测</small><h2>最多三个优先问题，每项都有成功标准</h2></div></header>
        <div class="recommendation-list">
          <article v-for="item in report.recommendations" :key="item.priority">
            <span>优先级 {{ item.priority }}</span><h3>{{ item.problem }}</h3>
            <dl>
              <div><dt>训练任务</dt><dd>{{ item.training_task }}</dd></div>
              <div><dt>可测量目标</dt><dd>{{ item.measurable_target }}</dd></div>
              <div><dt>复测协议</dt><dd>{{ item.retest_protocol }}</dd></div>
              <div><dt>成功标准</dt><dd>{{ item.success_criterion }}</dd></div>
            </dl>
          </article>
        </div>
      </section>

      <section class="report-module data-boundary-module">
        <header><span>09</span><div><small>数据边界</small><h2>报告说明每类数据从哪里来</h2></div></header>
        <div class="boundary-source-grid">
          <article v-for="group in report.data_boundary" :key="group.type">
            <strong>{{ group.type }}</strong><ul><li v-for="item in group.items" :key="item"><Check :size="13" />{{ item }}</li></ul>
          </article>
        </div>
      </section>

      <footer class="report-footer">
        <span>模板 {{ report.report.template_version }}</span>
        <span>公式 {{ report.report.formula_bundle_version }}</span>
        <span>标准 {{ report.report.standard_version }}</span>
      </footer>
    </main>

    <div v-else class="report-loading container">
      <CircleAlert v-if="error" :size="22" />
      <p>{{ error || '正在读取演示报告……' }}</p>
    </div>
  </div>
</template>

