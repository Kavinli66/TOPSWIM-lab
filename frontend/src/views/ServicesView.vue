<script setup lang="ts">
import { ArrowRight, Building2, Check, FileDown, FlaskConical, Users } from '@lucide/vue'
import { RouterLink } from 'vue-router'

import SectionHeading from '../components/SectionHeading.vue'

const audiences = [
  {
    icon: Users,
    title: '运动员与教练',
    english: '个人训练服务',
    body: '可从一次测试 / 比赛表现或一个专项技术问题开始，建立可复核的数据和动作证据。',
    needs: ['明确表现或技术问题', '提供符合要求的视频', '参与关键事件确认'],
  },
  {
    icon: Building2,
    title: '校队与俱乐部',
    english: '团队管理服务',
    body: '统一拍摄协议、报告口径和复核流程，形成可横向管理的技术档案。',
    needs: ['批次运动员与权限范围', '统一场地和采集流程', '教练复核责任人'],
  },
  {
    icon: FlaskConical,
    title: '科研与技术合作',
    english: '科研技术合作',
    body: '围绕特定动作事件、姿态变量或模型评估建立可重复的数据工作流。',
    needs: ['明确研究问题与标签定义', '确认数据合规和导出范围', '共同制定质量门槛'],
  },
]

const serviceProcess = [
  ['01', '需求界定', '先明确主项、分析片段、要回答的技术问题和现有证据。'],
  ['02', '采集方案', '确定机位、帧率、泳道、距离参照和是否需要同步双摄。'],
  ['03', '样片预检', '检查可见度与可分析范围，提前说明不能输出的项目。'],
  ['04', '分析复核', '模型生成候选，运动员或教练完成事件与关键点确认。'],
  ['05', '报告交付', '输出证据、指标、技术优先级和适用训练方法。'],
]

const commitments = [
  '不会把国家等级参考写成官方认证',
  '不会从水花或身体晃动猜测水下腿',
  '不会在缺少实体参照时输出 15 米过线',
  '不会用单机位视频宣称真实力或三维关节角',
  '不会把伤病风险提示写成医学诊断',
  '不会用用户最终值覆盖智能系统原始预测',
]
</script>

<template>
  <div class="page services-page">
    <section class="page-hero service-hero">
      <div class="container page-hero-grid">
        <div>
          <p class="eyebrow">定制服务</p>
          <h1>根据问题设计数据与技术评估，<br />不销售一份通用报告。</h1>
        </div>
        <div class="page-hero-aside">
          <p>
            定制服务从问题定义和拍摄条件开始。可以独立开展运动表现分析、专项技术评估，也可以把两者连接成完整会诊。
          </p>
          <RouterLink class="text-link light" to="/contact">
            准备合作需求
            <ArrowRight :size="16" />
          </RouterLink>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="服务对象 / 01"
          title="同一套证据标准，适配不同协作方式。"
          description="服务深度可以不同，但原始数据、人工修正和结论边界的要求保持一致。"
        />
        <div class="audience-grid">
          <article v-for="audience in audiences" :key="audience.title">
            <component :is="audience.icon" :size="24" />
            <small>{{ audience.english }}</small>
            <h2>{{ audience.title }}</h2>
            <p>{{ audience.body }}</p>
            <ul>
              <li v-for="need in audience.needs" :key="need">
                <Check :size="15" />{{ need }}
              </li>
            </ul>
          </article>
        </div>
      </div>
    </section>

    <section class="section collaboration-section">
      <div class="container collaboration-grid">
        <div>
          <p class="eyebrow">服务流程 / 02</p>
          <h2>每次合作先对齐问题、证据和责任人。</h2>
          <p>
            在分析开始前确认哪些事件由模型提出、哪些需要教练确认、哪些指标需要场地标定，减少交付后的解释成本。
          </p>
        </div>
        <ol class="service-process">
          <li v-for="[number, title, body] in serviceProcess" :key="number">
            <span>{{ number }}</span>
            <div>
              <strong>{{ title }}</strong>
              <p>{{ body }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section class="section section-light service-matrix-section">
      <div class="container">
        <SectionHeading
          eyebrow="交付内容 / 03"
          title="从一次比赛复盘，到团队级技术档案。"
          description="服务范围随着采集质量和协作深度增加，而不是简单增加页面和文字。"
        />
        <div class="service-matrix">
          <div class="service-matrix-row service-matrix-head">
            <span>服务层级</span><span>适合场景</span><span>核心交付</span><span>复核方式</span>
          </div>
          <div class="service-matrix-row">
            <strong>运动表现分析</strong><p>测试 / 比赛复盘</p><p>四阶段分段、距离、速度与节奏</p><p>运动员 / 教练确认</p>
          </div>
          <div class="service-matrix-row">
            <strong>专项技术评估</strong><p>专项技术会诊</p><p>事件、关键点、运动学指标</p><p>教练与技术人员联合复核</p>
          </div>
          <div class="service-matrix-row">
            <strong>团队服务</strong><p>校队与俱乐部</p><p>统一采集、批次报告、档案</p><p>指定教练审核队列</p>
          </div>
          <div class="service-matrix-row">
            <strong>科研合作</strong><p>数据与模型合作</p><p>标签协议、结构化导出、质量报告</p><p>双方定义抽检与验收</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section report-sample-section">
      <div class="container report-sample-grid">
        <div>
          <p class="eyebrow">报告参考 / 04</p>
          <h2>技术报告版式参考</h2>
          <p>
            此文件用于讨论信息密度、关键帧和页面节奏，不代表当前平台已经验证其中全部结论。正式报告会把证据、置信度、不可测量原因和模板版本写入交付物。
          </p>
          <a
            class="button button-primary"
            href="/reports/technical-report-sample.pdf"
            target="_blank"
            rel="noopener"
            download
          >
            <FileDown :size="17" />下载技术报告范例
          </a>
        </div>
        <aside>
          <small>报告交付规格</small>
          <article><strong>普通版 · 约 2 页</strong><p>分段成绩、关键帧点线、等级差距模型、证据支持的动作暴露提示。</p></article>
          <article><strong>专业版 · 约 5 页</strong><p>增加阶段时序、周期稳定性、多关键帧、误差、修正审计与复测标准。</p></article>
          <p>报告页数是信息结构目标，不以填充文字凑页。</p>
        </aside>
      </div>
    </section>

    <section class="section standards-section">
      <div class="container standards-grid">
        <div>
          <p class="eyebrow">服务边界 / 05</p>
          <h2>有些内容，我们明确不做。</h2>
          <p>专业服务需要可解释的边界。以下原则不因客户类型或报告等级而改变。</p>
        </div>
        <ul>
          <li v-for="(commitment, index) in commitments" :key="commitment">
            <span>0{{ index + 1 }}</span>
            <p>{{ commitment }}</p>
          </li>
        </ul>
      </div>
    </section>

    <section class="section page-cta">
      <div class="container page-cta-inner">
        <div>
          <p class="eyebrow">合作需求整理</p>
          <h2>准备一段样片，并说明要看表现还是专项技术。</h2>
        </div>
        <RouterLink class="button button-inverse" to="/contact">
          联系我们
          <ArrowRight :size="17" />
        </RouterLink>
      </div>
    </section>
  </div>
</template>
