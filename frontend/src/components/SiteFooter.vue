<script setup lang="ts">
import { RouterLink } from 'vue-router'

import BrandMark from './BrandMark.vue'
</script>

<template>
  <footer class="site-footer">
    <div class="footer-main container">
      <div class="footer-identity">
        <RouterLink class="brand" to="/" aria-label="TOPSWIM LAB 首页">
          <BrandMark />
          <span class="brand-copy">
            <strong>TOPSWIM</strong>
            <small>LAB</small>
          </span>
        </RouterLink>
        <p>把游泳视频转化为可复核的事件、姿态、指标与训练证据。</p>
      </div>

      <div class="footer-links">
        <section>
          <h2>平台</h2>
          <RouterLink to="/">整体</RouterLink>
          <RouterLink to="/performance">运动表现分析</RouterLink>
          <RouterLink to="/technique">专项技术评估</RouterLink>
          <RouterLink to="/services">定制服务</RouterLink>
          <RouterLink to="/professional/login">专业人员入口</RouterLink>
        </section>
        <section>
          <h2>原则</h2>
          <span>智能系统提出候选，用户最终确认</span>
          <span>不可见，不推断</span>
          <span>结论回到原始帧</span>
        </section>
      </div>
    </div>
    <div class="footer-bottom container">
      <span>© 2026 TOPSWIM LAB</span>
      <span>样例报告与赛事服务 · 以证据为基础的游泳分析</span>
    </div>
  </footer>
</template>
