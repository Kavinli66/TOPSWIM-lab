<script setup lang="ts">
import { ArrowRight, FileText, Gauge, ShieldCheck, Target } from '@lucide/vue'
import { RouterLink } from 'vue-router'

import SectionHeading from '../components/SectionHeading.vue'
import { performanceStages, techniqueModules } from '../data/analysis'

const evidenceSteps = [
  ['01', '提交样片与问题', '先说明比赛项目、想回答的问题和现有拍摄条件。'],
  ['02', '确认分析边界', '专业人员预检画面，明确可输出项目、不可测量项和交付范围。'],
  ['03', '智能候选与复核', '系统提出事件与二维标点候选；专业人员逐项确认关键帧和结论。'],
  ['04', '报告交付与复测', '交付带证据回链的报告，并约定训练任务与同条件复测标准。'],
]
</script>

<template>
  <div class="page home-page">
    <section class="home-hero">
      <div class="container hero-grid">
        <div class="hero-copy">
          <p class="eyebrow">专业游泳表现与技术报告服务</p>
          <h1>把一场比赛，变成<br />教练可以复核的技术报告。</h1>
          <p class="hero-lead">
            TOPSWIM LAB 将比赛或训练视频整理为关键帧证据、阶段事件、技术发现和复测建议。智能系统提高效率，专业人员对最终报告负责。
          </p>
          <div class="hero-actions">
            <RouterLink class="button button-primary" to="/report/demo">
              查看完整样例报告
              <ArrowRight :size="17" />
            </RouterLink>
            <RouterLink class="button button-secondary" to="/submit">
              上传视频申请报告
            </RouterLink>
          </div>
          <dl class="hero-facts">
            <div>
              <dt>1:1</dt>
              <dd>关键帧回链</dd>
            </div>
            <div>
              <dt>人工</dt>
              <dd>最终复核</dd>
            </div>
            <div>
              <dt>100%</dt>
              <dd>数字可追溯</dd>
            </div>
          </dl>
        </div>

        <figure class="hero-figure">
          <img
            src="/images/swimmer-hero.png"
            alt="水下侧视流线姿态的游泳运动员"
            width="1672"
            height="941"
          />
          <figcaption>
            <span>视频 + 成绩 → 专家复核 → 技术报告</span>
            <strong>模型提出候选，专业人员确认事件、标点、关键帧与结论</strong>
            <small>每个重要数值带来源、置信度、证据与成立条件</small>
          </figcaption>
          <div class="measure-marker marker-a" aria-hidden="true"></div>
          <div class="measure-marker marker-b" aria-hidden="true"></div>
          <div class="measure-marker marker-c" aria-hidden="true"></div>
          <div class="frame-reference">侧拍机位 · 拍摄参考</div>
        </figure>
      </div>
    </section>

    <section class="principle-strip" aria-label="核心方法原则">
      <div class="container principle-grid">
        <article>
          <FileText :size="20" />
          <div><strong>报告是产品</strong><span>网页报告与打印 / PDF</span></div>
        </article>
        <article>
          <Target :size="20" />
          <div><strong>等级目标</strong><span>官方总成绩线与个性化分段</span></div>
        </article>
        <article>
          <Gauge :size="20" />
          <div><strong>最少量审核</strong><span>只核对影响报告的低置信事件</span></div>
        </article>
        <article>
          <ShieldCheck :size="20" />
          <div><strong>部分报告</strong><span>证据不足时明确未输出原因</span></div>
        </article>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="报告价值 / 01"
          title="回答“差多少、慢在哪里、下一次怎么验证”。"
          description="模型是后台的数据提取工具。用户看到的是成绩差距、阶段损失、目标计划、证据和复测标准。"
        />
        <div class="analysis-pillar-grid">
          <article>
            <header><span>01</span><small>成绩与等级</small></header>
            <h2>离下一等级还差多少</h2>
            <p>查询版本化国家等级标准，区分官方成绩、用户输入和视频估算。</p>
            <ul>
              <li>当前成绩、PB、当前水平和下一等级</li>
              <li>差距秒数、差距百分比和数据质量</li>
              <li>均衡与个性化两套目标分段</li>
            </ul>
            <RouterLink to="/report/demo">查看等级与分段样例 <ArrowRight :size="16" /></RouterLink>
          </article>
          <article>
            <header><span>02</span><small>阶段与复测</small></header>
            <h2>时间主要损失在哪里</h2>
            <p>把比赛拆成可复核阶段，并把优先问题转成训练任务和成功标准。</p>
            <ul>
              <li>出发、途中游、转身和到边时间线</li>
              <li>最多三个主要损失与潜在收益</li>
              <li>训练任务、量化目标和复测协议</li>
            </ul>
            <RouterLink to="/report/demo">查看 200 米完整报告 <ArrowRight :size="16" /></RouterLink>
          </article>
        </div>
      </div>
    </section>

    <section class="section evidence-section">
      <div class="container">
        <SectionHeading
          eyebrow="比赛阶段结构 / 02"
          title="比赛表现按四个阶段连续分析。"
          description="四个阶段属于同一条比赛时间链。平台既报告每段数据，也检查阶段之间如何衔接。"
        />
        <div class="race-stage-strip">
          <article v-for="stage in performanceStages" :key="stage.id">
            <span>{{ stage.index }}</span>
            <small>{{ stage.english }}</small>
            <h3>{{ stage.name }}</h3>
            <p>{{ stage.purpose }}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="专项技术模块 / 03"
          title="专项技术使用不同的事件链和运动学指标。"
          description="出发、转身和途中游的技术问题不同。平台不会用一套固定角度指标覆盖所有专项。"
        />
        <div class="technique-overview-grid">
          <article v-for="module in techniqueModules" :key="module.id">
            <header><span>{{ module.index }}</span><small>{{ module.english }}</small></header>
            <h3>{{ module.name }}</h3>
            <p>{{ module.question }}</p>
            <strong>代表性指标</strong>
            <ul>
              <li v-for="metric in module.kinematics.slice(0, 4)" :key="metric">{{ metric }}</li>
            </ul>
          </article>
        </div>
      </div>
    </section>

    <section class="section evidence-section">
      <div class="container">
        <SectionHeading
          eyebrow="报告服务流程 / 04"
          title="从一段样片开始，先确认能回答什么。"
          description="完整比赛可以做连续表现报告；单个泳段、转身或出发片段生成覆盖范围内的部分报告。"
        />
        <div class="evidence-flow">
          <article v-for="[number, title, body] in evidenceSteps" :key="number">
            <div><span>{{ number }}</span><small>可复核数据</small></div>
            <h3>{{ title }}</h3>
            <p>{{ body }}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-light measurement-section">
      <div class="container measurement-layout">
        <div>
          <p class="eyebrow">数据来源与追溯 / 05</p>
          <h2>一份报告中的每个数字，都应该能说明从哪里来。</h2>
          <p>
            官方成绩、用户输入、直接观察、模型检测、标定估算和公式推导使用不同标签；修正不会覆盖原始结果。
          </p>
          <RouterLink class="text-link" to="/report/demo">
            查看报告证据页
            <ArrowRight :size="16" />
          </RouterLink>
        </div>
        <div class="status-board">
          <header><span>数据记录分层</span><small>所有修改可追溯</small></header>
          <article>
            <i class="status-dot estimated"></i>
            <div><strong>官方结果 / 用户输入</strong><span>总成绩、PB、项目、池型和分段</span></div>
            <em>事实来源</em>
          </article>
          <article>
            <i class="status-dot measured"></i>
            <div><strong>观察 / 模型 / 标定</strong><span>事件、关键帧、置信度和人工修正</span></div>
            <em>证据来源</em>
          </article>
          <article>
            <i class="status-dot unavailable"></i>
            <div><strong>公式推导</strong><span>等级差距、目标分段、潜在收益和限制</span></div>
            <em>可重生成</em>
          </article>
        </div>
      </div>
    </section>

    <section class="section closing-section">
      <div class="container closing-panel">
        <div>
          <p class="eyebrow">赛事与团队服务</p>
          <h2>先看完整样例，再用一段真实样片确认合作范围。</h2>
          <p>当前优先支持单个运动员、自由泳、25 米池和 50 米池、水面侧视视频。</p>
        </div>
        <RouterLink class="button button-inverse" to="/submit">
          上传真实样片
          <ArrowRight :size="17" />
        </RouterLink>
      </div>
    </section>
  </div>
</template>
