<script setup lang="ts">
import { ArrowRight, Check, Clock3, Gauge, Ruler, Waves } from '@lucide/vue'
import { RouterLink } from 'vue-router'

import PerformanceReportLab from '../components/PerformanceReportLab.vue'
import SectionHeading from '../components/SectionHeading.vue'
import { performanceStages } from '../data/analysis'

const dataFamilies = [
  ['时间', '比赛时间数据', '总时间、分段、阶段持续时间、事件间隔与多次测试中位数'],
  ['距离', '物理距离数据', '破水距离、进壁距离、最后一划距离；只在存在可靠物理参照时输出'],
  ['速度', '速度与配速数据', '阶段平均速度、速度保持与末段衰减；不把像素移动直接写成米每秒'],
  ['节奏', '动作节奏数据', '划频、划数、周期时长、变异系数与呼吸频率'],
]

const reportSections = [
  ['01', '测试 / 比赛概览', '项目、泳姿、总成绩、视频条件、标定信息与可用数据范围。'],
  ['02', '四阶段数据', '出发、途中游、转身、到边的分段、距离、速度与节奏。'],
  ['03', '关键表现发现', '只基于已确认数据指出主要时间损失与稳定性问题。'],
  ['04', '证据与边界', '关键帧、事件时间、指标状态、不可测量项目及原因。'],
]
</script>

<template>
  <div class="page performance-page">
    <section class="page-hero compact-hero">
      <div class="container page-hero-grid">
        <div>
          <p class="eyebrow">运动表现分析</p>
          <h1>用阶段数据，重建测试与比赛表现。</h1>
        </div>
        <div class="page-hero-aside">
          <p>
            运动表现分析专注于“发生了什么”：把一场比赛拆成出发、途中游、转身和到边，输出可复核的时间、距离、速度与节奏数据。
          </p>
          <dl>
            <div><dt>4</dt><dd>连续比赛阶段</dd></div>
            <div><dt>4</dt><dd>核心数据族</dd></div>
            <div><dt>3</dt><dd>指标状态</dd></div>
          </dl>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="比赛阶段 / 01"
          title="四个阶段，分别定义事件和数据。"
          description="每个阶段都有独立的候选事件、输出指标和成立条件；最终仍连接成完整比赛时间线。"
        />
        <div class="product-service-list">
          <article v-for="stage in performanceStages" :id="stage.id" :key="stage.id" class="product-service">
            <header>
              <span>{{ stage.index }}</span>
              <div><small>{{ stage.english }}</small><h2>{{ stage.name }}</h2></div>
              <em>表现数据</em>
            </header>
            <p class="service-summary">{{ stage.purpose }}</p>
            <div class="service-definition-grid">
              <section>
                <h3><Clock3 :size="17" />事件链</h3>
                <ul><li v-for="event in stage.events" :key="event"><Check :size="15" />{{ event }}</li></ul>
              </section>
              <section>
                <h3><Gauge :size="17" />数据输出</h3>
                <ul><li v-for="metric in stage.metrics" :key="metric"><Check :size="15" />{{ metric }}</li></ul>
              </section>
              <aside>
                <small>测量成立条件</small>
                <strong>成立条件</strong>
                <p>{{ stage.conditions }}</p>
              </aside>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section class="section comparison-section">
      <div class="container">
        <SectionHeading
          eyebrow="数据类别 / 02"
          title="数据输出围绕时间、距离、速度和节奏。"
          description="运动表现页面不使用动作角度堆砌结论；角度和姿态属于专项技术评估。"
        />
        <div class="performance-data-grid">
          <article v-for="[name, english, body] in dataFamilies" :key="english">
            <small>{{ english }}</small>
            <h3>{{ name }}</h3>
            <p>{{ body }}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="距离与时间标定 / 03"
          title="像素不是米，帧号也不是无限精度的时间。"
          description="报告会保存视频帧率、距离参照、事件帧和计算公式。采集条件不支持的指标明确标记为不可测量。"
        />
        <div class="calibration-grid">
          <article>
            <Ruler :size="24" />
            <small>物理距离参照</small>
            <h3>距离标定</h3>
            <p>使用池壁、泳道线标志或人工确认的物理参照建立像素—距离映射，并记录适用画面范围。</p>
          </article>
          <article>
            <Clock3 :size="24" />
            <small>视频时间基准</small>
            <h3>时间基准</h3>
            <p>时间精度受原视频帧率约束。低帧率视频不输出超出帧间隔能力的毫秒级结论。</p>
          </article>
          <article>
            <Waves :size="24" />
            <small>画面可见度</small>
            <h3>可见度</h3>
            <p>水花、遮挡、折射和移动镜头会降低置信度；必要时要求用户复核或取消该指标。</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section public-report-entry">
      <div class="container">
        <SectionHeading
          eyebrow="大众上传流程 / 04"
          title="上传、检查、分析、最少量审核，然后生成报告。"
          description="普通用户不需要逐帧标全身关键点；只有低置信度或影响报告的关键事件才进入审核。"
        />
        <div class="public-entry-card">
          <div>
            <small>PUBLIC / 大众上传版</small>
            <h3>完整比赛和单个泳段都可以开始</h3>
            <p>视频不完整时生成部分报告；无法可靠识别的数据保留为“未输出”，不会让整份报告失败。</p>
          </div>
          <RouterLink class="button button-primary" to="/analyze">开始生成报告 <ArrowRight :size="16" /></RouterLink>
          <RouterLink class="button button-secondary" to="/report/demo">查看演示报告</RouterLink>
        </div>
      </div>
    </section>

    <section class="section section-light report-output-section">
      <div class="container">
        <SectionHeading
          eyebrow="分析报告输出 / 05"
          title="官方总成绩线与 AI 推荐分段明确分开。"
          description="等级标准来自版本化后端模块；目标分段由可解释引擎生成，严格加总到目标总成绩。"
        />
        <PerformanceReportLab />
      </div>
    </section>

    <section class="section evidence-section">
      <div class="container">
        <SectionHeading
          eyebrow="固定版式报告 / 06"
          title="报告先呈现比赛数据，再说明证据边界。"
          description="报告文件由结构化指标和固定模板生成，语言模型只负责从已验证数据中生成短解释。"
        />
        <ol class="report-structure">
          <li v-for="[number, title, body] in reportSections" :key="number">
            <span>{{ number }}</span>
            <div><strong>{{ title }}</strong><p>{{ body }}</p></div>
          </li>
        </ol>
      </div>
    </section>

    <section class="section page-cta">
      <div class="container page-cta-inner">
        <div>
          <p class="eyebrow">从表现数据到专项技术</p>
          <h2>表现数据说明哪里损失，专项技术评估继续解释动作原因。</h2>
        </div>
        <RouterLink class="button button-inverse" to="/technique">
          查看专项技术评估
          <ArrowRight :size="17" />
        </RouterLink>
      </div>
    </section>
  </div>
</template>
