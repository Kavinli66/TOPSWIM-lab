<script setup lang="ts">
import { Check, CheckCircle2, ClipboardCheck, Copy } from '@lucide/vue'
import { computed, ref } from 'vue'

import SectionHeading from '../components/SectionHeading.vue'

const role = ref('运动员')
const service = ref('运动表现分析 · 完整比赛')
const stroke = ref('自由泳')
const goal = ref('')
const availableVideo = ref('有一段可用样片')
const summaryReady = ref(false)
const copied = ref(false)

const summary = computed(
  () =>
    [
      'TOPSWIM LAB 内测需求摘要',
      `身份：${role.value}`,
      `意向服务：${service.value}`,
      `泳姿：${stroke.value}`,
      `现有素材：${availableVideo.value}`,
      `希望回答的问题：${goal.value.trim() || '尚未填写'}`,
    ].join('\n'),
)

const buildSummary = () => {
  summaryReady.value = true
  copied.value = false
}

const copySummary = async () => {
  try {
    await navigator.clipboard.writeText(summary.value)
    copied.value = true
  } catch {
    copied.value = false
  }
}

const preparationItems = [
  '10–30 秒、画面稳定的原始视频样片',
  '泳姿、主项和本次训练强度',
  '目标运动员或目标泳道说明',
  '最想回答的一个技术问题',
  '如需距离指标，说明可用的池壁或标线参照',
]
</script>

<template>
  <div class="page contact-page">
    <section class="page-hero contact-hero">
      <div class="container page-hero-grid">
        <div>
          <p class="eyebrow">联系我们 · 内部测试</p>
          <h1>联系我们，先确定要分析表现还是专项技术。</h1>
        </div>
        <div class="page-hero-aside">
          <p>
            当前处于内部测试阶段。本页帮助运动员、教练和合作团队整理运动表现、专项技术或定制合作需求。
          </p>
          <div class="privacy-note">
            <CheckCircle2 :size="18" />
            <span>所有表单内容仅保留在当前浏览器页面</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-light">
      <div class="container">
        <SectionHeading
          eyebrow="联系前准备 / 01"
          title="准备这些信息，可以更快判断项目是否可测量。"
          description="不需要先写完整方案。一段样片、一个问题和基本拍摄条件，足以完成第一轮评估。"
        />
        <div class="contact-preparation">
          <ol>
            <li v-for="(item, index) in preparationItems" :key="item">
              <span>0{{ index + 1 }}</span>
              <p>{{ item }}</p>
            </li>
          </ol>
          <aside>
            <small>当前不会发送数据</small>
            <h2>内测入口尚未连接后端</h2>
            <p>
              本次只建设前端，因此当前页面不会传输文件或联系方式。正式接入时将补充授权、隐私说明和删除政策。
            </p>
          </aside>
        </div>
      </div>
    </section>

    <section class="section intake-section">
      <div class="container intake-grid">
        <div>
          <p class="eyebrow">合作需求整理 / 02</p>
          <h2>生成一份清晰的合作需求摘要。</h2>
          <p>摘要只在本地生成。你可以复制保存，等内测渠道开放后直接使用。</p>
          <ul>
            <li><Check :size="15" />不收集姓名与联系方式</li>
            <li><Check :size="15" />不上传视频或图片</li>
            <li><Check :size="15" />不写入浏览器持久存储</li>
          </ul>
        </div>

        <form class="intake-form" @submit.prevent="buildSummary">
          <div class="form-row">
            <label>
              <span>你的身份</span>
              <select v-model="role">
                <option>运动员</option>
                <option>教练</option>
                <option>校队 / 俱乐部负责人</option>
                <option>科研或技术合作方</option>
              </select>
            </label>
            <label>
              <span>意向服务</span>
              <select v-model="service">
                <option>运动表现分析 · 完整比赛</option>
                <option>运动表现分析 · 测试片段</option>
                <option>专项技术评估 · 出发</option>
                <option>专项技术评估 · 转身</option>
                <option>专项技术评估 · 途中游</option>
                <option>团队 / 俱乐部定制</option>
                <option>科研与模型合作</option>
              </select>
            </label>
          </div>
          <div class="form-row">
            <label>
              <span>主要泳姿</span>
              <select v-model="stroke">
                <option>自由泳</option>
                <option>仰泳</option>
                <option>蛙泳</option>
                <option>蝶泳</option>
                <option>混合泳 / 待确认</option>
              </select>
            </label>
            <label>
              <span>现有素材</span>
              <select v-model="availableVideo">
                <option>有一段可用样片</option>
                <option>可以重新拍摄</option>
                <option>需要先制定拍摄方案</option>
              </select>
            </label>
          </div>
          <label>
            <span>最希望回答的技术问题</span>
            <textarea
              v-model="goal"
              rows="5"
              maxlength="300"
              placeholder="例如：破水后的第一划是否过早，导致速度损失？"
            ></textarea>
            <small>{{ goal.length }} / 300</small>
          </label>
          <button class="button button-primary" type="submit">
            <ClipboardCheck :size="17" />
            生成本地需求摘要
          </button>
        </form>
      </div>

      <div v-if="summaryReady" class="container summary-panel" aria-live="polite">
        <header>
          <div>
            <small>本地生成摘要</small>
            <h2>内测需求摘要</h2>
          </div>
          <button type="button" @click="copySummary">
            <CheckCircle2 v-if="copied" :size="16" />
            <Copy v-else :size="16" />
            {{ copied ? '已复制' : '复制摘要' }}
          </button>
        </header>
        <pre>{{ summary }}</pre>
      </div>
    </section>
  </div>
</template>
