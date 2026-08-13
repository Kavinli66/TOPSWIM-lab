<script setup lang="ts">
import { ArrowRight, Printer } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import { publicApiFetch } from '../lib/reportApi'

const report = ref<any>()
const error = ref('')

onMounted(async () => {
  try {
    report.value = await publicApiFetch('reports/demo')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '报告预览读取失败'
  }
})
</script>

<template>
  <div class="report-lab api-report-preview">
    <header>
      <div>
        <small>后端版本化标准 + 目标计划引擎</small>
        <h3>男子 200 米自由泳演示</h3>
      </div>
      <span>50 米池 · PUBLIC 报告</span>
    </header>

    <section v-if="report" class="report-sheet">
      <div class="report-summary">
        <small>{{ report.athlete.name }}</small>
        <h4>从 {{ report.race.current_time }} 到 {{ report.race.target_level }}</h4>
        <div>
          <article><span>当前成绩</span><strong>{{ report.race.current_time }}</strong></article>
          <article><span>官方目标成绩</span><strong>{{ report.race.official_target_time }}</strong></article>
          <article><span>总差距</span><strong>{{ (report.race.gap_ms / 1000).toFixed(2) }} 秒</strong></article>
          <article><span>数据质量</span><strong>{{ report.report.data_quality_score }}/100</strong></article>
        </div>
      </div>
      <div class="split-table">
        <div class="split-row split-head">
          <span>分段</span><span>当前</span><span>个性化目标</span><span>需改善</span><span>依据</span>
        </div>
        <div v-for="row in report.splits" :key="row.index" class="split-row">
          <strong>{{ row.distance }}</strong>
          <span>{{ row.current }}</span>
          <span>{{ row.target }}</span>
          <span>{{ (row.improvement_ms / 1000).toFixed(2) }} 秒</span>
          <span>AI 推荐分段</span>
        </div>
      </div>
      <p class="report-disclaimer">
        {{ report.race.disclaimer }} 所有目标分段均不属于官方等级标准。
      </p>
    </section>
    <p v-else class="report-disclaimer">{{ error || '正在读取版本化报告数据……' }}</p>

    <footer>
      <p>标准、公式、输入快照和报告模板分别保存版本，报告可以重新生成。</p>
      <RouterLink class="button button-secondary" to="/report/demo"><Printer :size="16" />查看并打印完整报告</RouterLink>
      <RouterLink class="button button-primary" to="/analyze">开始生成报告 <ArrowRight :size="16" /></RouterLink>
    </footer>
  </div>
</template>
