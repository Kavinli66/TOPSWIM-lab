<script setup lang="ts">
import { FileDown, ShieldOff, Target, Upload } from '@lucide/vue'

import ExpressAnalysisWorkbench from '../components/ExpressAnalysisWorkbench.vue'
import BrandMark from '../components/BrandMark.vue'
</script>

<template>
  <div class="page express-analysis-page">
    <header class="express-header">
      <div><BrandMark /><span><strong>TOPSWIM LAB</strong><small>EXPRESS · 本地加急版</small></span></div>
      <RouterLink to="/">返回介绍页</RouterLink>
    </header>

    <section class="express-intro">
      <div>
        <p class="eyebrow">EXPRESS VIDEO REVIEW</p>
        <h1>少填信息，按距离标点，<br />直接形成报告。</h1>
        <p>只保留视频、项目、距离、比赛成绩和出发反应时间。系统按比赛结构生成标点，专业人员负责最终确认。</p>
      </div>
      <ol>
        <li><Upload :size="19" /><span><strong>01 选择本机视频</strong><small>网页只取得临时读取权限</small></span></li>
        <li><Target :size="19" /><span><strong>02 按项目与距离标点</strong><small>50、100、200 米使用不同清单</small></span></li>
        <li><FileDown :size="19" /><span><strong>03 复核并导出报告</strong><small>关键帧与分段表直接进入报告</small></span></li>
      </ol>
    </section>

    <aside class="express-boundary">
      <ShieldOff :size="20" />
      <p><strong>使用前知道：</strong>刷新、关闭页面或浏览器清理会话后，本次标注和报告会丢失。请生成报告后立即选择“打印 / 另存为 PDF”。</p>
    </aside>

    <section class="express-workbench-wrap">
      <ExpressAnalysisWorkbench />
    </section>
  </div>
</template>
