<script setup lang="ts">
import { FileDown, LockOpen, ShieldOff, Upload } from '@lucide/vue'

import AnalysisWorkbench from '../components/AnalysisWorkbench.vue'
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
        <p class="eyebrow">STATIC BROWSER WORKFLOW</p>
        <h1>选择视频、人工复核，<br />直接导出报告。</h1>
        <p>无需登录，不上传服务器，不建立客户记录。视频分析、关键帧和报告内容只存在于当前浏览器会话。</p>
      </div>
      <ol>
        <li><Upload :size="19" /><span><strong>01 选择本机视频</strong><small>网页只取得临时读取权限</small></span></li>
        <li><LockOpen :size="19" /><span><strong>02 标点与骨架复核</strong><small>智能候选由团队成员确认</small></span></li>
        <li><FileDown :size="19" /><span><strong>03 打印为 PDF</strong><small>报告不经过后端保存</small></span></li>
      </ol>
    </section>

    <aside class="express-boundary">
      <ShieldOff :size="20" />
      <p><strong>使用前知道：</strong>刷新、关闭页面或浏览器清理会话后，本次标注和报告会丢失。请生成报告后立即选择“打印 / 另存为 PDF”。</p>
    </aside>

    <section class="express-workbench-wrap">
      <AnalysisWorkbench domain="performance" initial-phase="start" local-only />
    </section>
  </div>
</template>
