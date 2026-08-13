<script setup lang="ts">
import { Check, Database, Eye, ScanLine, UserRoundCheck } from '@lucide/vue'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'

import SectionHeading from '../components/SectionHeading.vue'
import { strokeMetricSets, techniqueModules, type StrokeMetricSet } from '../data/analysis'

const activeStrokeId = ref<StrokeMetricSet['id']>('freestyle')
const activeStroke = computed(
  () => strokeMetricSets.find((stroke) => stroke.id === activeStrokeId.value) ?? strokeMetricSets[0],
)

</script>

<template>
  <div class="page technique-page">
    <section class="page-hero analysis-hero">
      <div class="container analysis-hero-grid">
        <div>
          <p class="eyebrow">专项技术评估</p>
          <h1>不同专项，使用不同的运动学问题。</h1>
          <p>
            专项技术评估不只是“识别骨架”。它先定义动作阶段，再选择能回答该专项问题的角度、位置、对称性和时序指标。
          </p>
        </div>
        <figure>
          <img src="/images/pose-reference.jpg" alt="运动员身体关节点和连线参考图" width="1321" height="1640" />
          <figcaption>
            <span>人体姿态参考</span>
            <p>正式平台由连续帧姿态模型输出点线，不使用固定装饰骨架；被遮挡点必须保留不可见状态。</p>
          </figcaption>
        </figure>
      </div>
    </section>

    <section class="section technique-product-boundary">
      <div class="container">
        <SectionHeading
          eyebrow="报告中的专项技术 / 03"
          title="只在画面条件支持时，解释阶段表现的技术原因。"
          description="大众用户只看到可验证结论和关键帧；关键点逐帧修正已转为内部专家工具，不再是生成报告的必做步骤。"
        />
        <div class="public-entry-card">
          <div>
            <small>条件输出</small>
            <h3>表现报告先回答哪里损失，再决定是否需要专项解释</h3>
            <p>水面侧视不输出不可见关节、真实推进力或三维轨迹；证据不足时只说明补拍建议。</p>
          </div>
          <RouterLink class="button button-primary" to="/analyze">进入大众上传流程</RouterLink>
          <RouterLink class="button button-secondary" to="/report/demo">查看证据呈现</RouterLink>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="专项技术模块 / 01"
          title="出发、转身、途中游分别建模。"
          description="三类专项不共享一套固定关键帧。每个模块独立定义问题、事件链、运动学指标和输出边界。"
        />
        <div class="technique-module-list">
          <article v-for="module in techniqueModules" :key="module.id">
            <header>
              <span>{{ module.index }}</span>
              <div><small>{{ module.english }}</small><h2>{{ module.name }}</h2></div>
            </header>
            <blockquote>{{ module.question }}</blockquote>
            <div>
              <section>
                <h3>事件链</h3>
                <p>{{ module.eventChain.join(' → ') }}</p>
              </section>
              <section>
                <h3>代表性运动学指标</h3>
                <ul><li v-for="metric in module.kinematics" :key="metric"><Check :size="14" />{{ metric }}</li></ul>
              </section>
              <aside><small>测量边界</small><p>{{ module.boundary }}</p></aside>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section class="section analysis-workspace-section">
      <div class="container">
        <SectionHeading
          eyebrow="不同泳姿专项指标 / 02"
          title="途中游按四种泳姿切换指标字典。"
          description="泳姿结构不同，关键阶段、对称性条件和可靠可见点也不同。"
        />
        <div class="stroke-metric-lab">
          <div class="stroke-tabs" role="tablist" aria-label="泳姿专项指标">
            <button
              v-for="stroke in strokeMetricSets"
              :key="stroke.id"
              type="button"
              role="tab"
              :aria-selected="activeStrokeId === stroke.id"
              :class="{ active: activeStrokeId === stroke.id }"
              @click="activeStrokeId = stroke.id"
            >
              <strong>{{ stroke.name }}</strong>
              <small>{{ stroke.english }}</small>
            </button>
          </div>
          <div class="stroke-detail">
            <header>
              <div><small>{{ activeStroke.english }}</small><h2>{{ activeStroke.name }}专项指标</h2></div>
              <span>二维投影 · 条件输出</span>
            </header>
            <section>
              <small>动作阶段链</small>
              <p>{{ activeStroke.phases }}</p>
            </section>
            <div class="stroke-metric-grid">
              <article v-for="(metric, index) in activeStroke.metrics" :key="metric">
                <span>0{{ index + 1 }}</span><strong>{{ metric }}</strong>
              </article>
            </div>
            <aside><Eye :size="17" /><p>{{ activeStroke.visibilityRule }}</p></aside>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="人工逐帧复核 / 04"
          title="标点系统既要改事件，也要改关键点。"
          description="事件时间决定阶段；关键点坐标决定角度与姿态。两类标注都必须保留智能系统原始值和用户修正历史。"
        />
        <div class="workspace-shell technique-review-shell">
          <figure class="workspace-image">
            <img src="/images/analysis-workspace.png" alt="专项事件逐帧复核界面参考" width="2004" height="1921" />
            <figcaption>操作参考 · 逐帧复核</figcaption>
          </figure>
          <aside class="event-review">
            <header>
              <div><small>标注复核</small><strong>逐帧复核对象</strong></div>
              <span>2 类</span>
            </header>
            <div class="review-object-list">
              <article>
                <ScanLine :size="20" />
                <div><strong>动作事件</strong><p>候选帧、时间、前后事件顺序与置信度。</p></div>
              </article>
              <article>
                <UserRoundCheck :size="20" />
                <div><strong>人体关键点</strong><p>坐标、可见度、遮挡状态与用户拖动修正。</p></div>
              </article>
              <article>
                <Database :size="20" />
                <div><strong>审计记录</strong><p>原始值不覆盖；每次修正记录操作者、时间与原因。</p></div>
              </article>
            </div>
            <p class="workspace-note">只有被确认且满足可见度条件的数据，才能进入运动学指标计算。</p>
          </aside>
        </div>
      </div>
    </section>

    <section class="section metric-boundary-section">
      <div class="container">
        <SectionHeading
          eyebrow="指标输出状态 / 05"
          title="角度不是越多越好，成立条件比数量更重要。"
          description="每项运动学指标独立判断为已测量、估算或不可测量。"
        />
        <div class="boundary-table">
          <div class="boundary-row boundary-head"><span>状态</span><span>使用条件</span><span>报告表达</span><span>下一步</span></div>
          <div class="boundary-row">
            <strong>已测量</strong><p>关键点可见、机位稳定、公式适用</p><p>数值 + 帧 + 置信度</p><p>进入技术比较</p>
          </div>
          <div class="boundary-row">
            <strong>估算</strong><p>二维投影或标定仍有明确误差</p><p>展示假设与误差边界</p><p>教练复核</p>
          </div>
          <div class="boundary-row">
            <strong>不可测量</strong><p>遮挡、折射、机位或参照不满足</p><p>只写明原因，不补造数字</p><p>建议补拍机位</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
