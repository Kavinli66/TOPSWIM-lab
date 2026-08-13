<script setup lang="ts">
import { ArrowRight, CheckCircle2, FileVideo, ShieldCheck, Upload } from '@lucide/vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { RouterLink } from 'vue-router'

import { publicApiFetch } from '../lib/reportApi'

const selectedFile = ref<File>()
const secondaryFile = ref<File>()
const videoUrl = ref('')
const secondaryVideoUrl = ref('')
const duration = ref(0)
const secondaryDuration = ref(0)
const width = ref(0)
const height = ref(0)
const secondaryWidth = ref(0)
const secondaryHeight = ref(0)
const state = ref<'idle' | 'ready' | 'submitting' | 'submitted' | 'error'>('idle')
const error = ref('')
const receipt = ref<{ submission_id: string; receipt_code: string }>()

const form = ref({
  submitterName: '',
  contact: '',
  athleteAlias: '',
  eventName: '',
  stroke: 'freestyle',
  raceDistanceM: 50,
  serviceScope: 'both',
  course: 'LCM',
  cameraView: 'side',
  fps: 60,
  notes: '',
  dataRightsConfirmed: false,
  athleteConsentConfirmed: false,
  privacyNoticeAccepted: false,
  trainingOptIn: false,
  captureSetup: 'single_surface',
  syncMethod: 'start_signal',
  secondaryCameraView: 'oblique',
  secondaryFps: 60,
})

const metadataReady = computed(() => duration.value > 0 && width.value > 0 && height.value > 0)
const secondaryMetadataReady = computed(
  () =>
    secondaryDuration.value > 0 &&
    secondaryWidth.value > 0 &&
    secondaryHeight.value > 0,
)
const dualCamera = computed(() => form.value.captureSetup === 'dual_grandstand')
const canSubmit = computed(
  () =>
    Boolean(selectedFile.value) &&
    metadataReady.value &&
    (!dualCamera.value || (Boolean(secondaryFile.value) && secondaryMetadataReady.value)) &&
    form.value.submitterName.trim().length > 0 &&
    form.value.contact.trim().length > 0 &&
    form.value.fps > 0 &&
    form.value.dataRightsConfirmed &&
    form.value.athleteConsentConfirmed &&
    form.value.privacyNoticeAccepted &&
    state.value !== 'submitting',
)

function chooseVideo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  selectedFile.value = file
  videoUrl.value = URL.createObjectURL(file)
  duration.value = 0
  width.value = 0
  height.value = 0
  receipt.value = undefined
  error.value = ''
  state.value = 'ready'
}

function readMetadata(event: Event) {
  const video = event.target as HTMLVideoElement
  duration.value = Number.isFinite(video.duration) ? video.duration : 0
  width.value = video.videoWidth
  height.value = video.videoHeight
}

function chooseSecondaryVideo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (secondaryVideoUrl.value) URL.revokeObjectURL(secondaryVideoUrl.value)
  secondaryFile.value = file
  secondaryVideoUrl.value = URL.createObjectURL(file)
  secondaryDuration.value = 0
  secondaryWidth.value = 0
  secondaryHeight.value = 0
  receipt.value = undefined
  error.value = ''
  state.value = 'ready'
}

function readSecondaryMetadata(event: Event) {
  const video = event.target as HTMLVideoElement
  secondaryDuration.value = Number.isFinite(video.duration) ? video.duration : 0
  secondaryWidth.value = video.videoWidth
  secondaryHeight.value = video.videoHeight
}

async function submitVideo() {
  if (!canSubmit.value || !selectedFile.value) return
  state.value = 'submitting'
  error.value = ''
  try {
    const payload = new FormData()
    payload.append('video', selectedFile.value)
    payload.append('capture_setup', form.value.captureSetup)
    payload.append('sync_method', form.value.syncMethod)
    if (dualCamera.value && secondaryFile.value) {
      payload.append('secondary_video', secondaryFile.value)
      payload.append('secondary_fps', String(form.value.secondaryFps))
      payload.append(
        'secondary_frame_count',
        String(Math.max(1, Math.round(secondaryDuration.value * form.value.secondaryFps))),
      )
      payload.append('secondary_width', String(secondaryWidth.value))
      payload.append('secondary_height', String(secondaryHeight.value))
      payload.append('secondary_variable_frame_rate', 'false')
      payload.append('secondary_camera_view', form.value.secondaryCameraView)
    }
    payload.append('submitter_name', form.value.submitterName.trim())
    payload.append('contact', form.value.contact.trim())
    payload.append('athlete_alias', form.value.athleteAlias.trim())
    payload.append('event_name', form.value.eventName.trim())
    payload.append('stroke', form.value.stroke)
    payload.append('race_distance_m', String(form.value.raceDistanceM))
    payload.append('service_scope', form.value.serviceScope)
    payload.append('notes', form.value.notes.trim())
    payload.append('data_rights_confirmed', String(form.value.dataRightsConfirmed))
    payload.append('athlete_consent_confirmed', String(form.value.athleteConsentConfirmed))
    payload.append('privacy_notice_accepted', String(form.value.privacyNoticeAccepted))
    payload.append('training_opt_in', String(form.value.trainingOptIn))
    payload.append('fps', String(form.value.fps))
    payload.append('frame_count', String(Math.max(1, Math.round(duration.value * form.value.fps))))
    payload.append('width', String(width.value))
    payload.append('height', String(height.value))
    payload.append('variable_frame_rate', 'false')
    payload.append('camera_view', form.value.cameraView)
    payload.append('course', form.value.course)
    payload.append('pool_length', form.value.course === 'LCM' ? '50' : '25')
    payload.append('pool_length_unit', form.value.course === 'SCY' ? 'yd' : 'm')
    receipt.value = await publicApiFetch('public-submissions/', {
      method: 'POST',
      body: payload,
    })
    state.value = 'submitted'
  } catch (caught) {
    state.value = 'error'
    error.value = caught instanceof Error ? caught.message : '提交失败，请稍后重试。'
  }
}

onBeforeUnmount(() => {
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  if (secondaryVideoUrl.value) URL.revokeObjectURL(secondaryVideoUrl.value)
})
</script>

<template>
  <div class="page public-submit-page">
    <section class="submit-hero">
      <div class="container submit-hero-grid">
        <div>
          <p class="eyebrow">PUBLIC VIDEO CHANNEL</p>
          <h1>上传一段真实视频，<br />由专业人员把它做成报告。</h1>
          <p>任何人都可以提交。平台先检查画面能回答什么，再进行标点、骨架复核、指标计算与报告关键帧选取。</p>
          <div class="submit-hero-actions">
            <a href="#upload-form" class="button button-primary">开始上传 <ArrowRight :size="17" /></a>
            <RouterLink to="/report/demo" class="button button-secondary">先看示例报告</RouterLink>
          </div>
        </div>
        <ol>
          <li><span>01</span><div><strong>公众提交</strong><small>视频、项目、联系方式和许可</small></div></li>
          <li><span>02</span><div><strong>专业标注</strong><small>事件点、骨架点与不可测量项</small></div></li>
          <li><span>03</span><div><strong>专家复核</strong><small>关键帧、公式与结论逐项确认</small></div></li>
          <li><span>04</span><div><strong>报告交付</strong><small>网页 / 打印报告与复测标准</small></div></li>
        </ol>
      </div>
    </section>

    <section id="upload-form" class="section section-light">
      <div class="container public-upload-layout">
        <form class="public-upload-form" @submit.prevent="submitVideo">
          <header><p class="eyebrow">提交信息</p><h2>先建立可复核的视频任务</h2><span>带 * 为必填；每个视频最大 2 GB。</span></header>

          <div class="public-form-grid capture-setup-grid">
            <label>采集方式
              <select v-model="form.captureSetup">
                <option value="single_surface">单机位水面视频</option>
                <option value="dual_grandstand">看台水上双机位（试点）</option>
              </select>
            </label>
            <label v-if="dualCamera">双机同步方法
              <select v-model="form.syncMethod">
                <option value="visual_flash">共同可见的同步闪光 / 灯板</option>
                <option value="start_signal">两机共同记录起跳信号</option>
                <option value="manual_event">人工对齐共同动作事件</option>
              </select>
            </label>
          </div>
          <p v-if="dualCamera" class="dual-camera-boundary">A 机位是计时与事件标点事实源；B 机位用于遮挡复核和补充姿态证据。双机位不等于三维测量。</p>

          <label class="public-video-drop">
            <Upload :size="26" />
            <strong>{{ selectedFile?.name || (dualCamera ? '选择 A 机位主原片 *' : '选择比赛或训练视频 *') }}</strong>
            <span>{{ selectedFile ? `${(selectedFile.size / 1024 / 1024).toFixed(1)} MB` : 'MP4、MOV 或浏览器可读取的视频格式' }}</span>
            <input type="file" accept="video/*" required @change="chooseVideo" />
          </label>
          <video v-if="videoUrl" :src="videoUrl" controls preload="metadata" @loadedmetadata="readMetadata"></video>
          <p v-if="metadataReady" class="video-metadata"><FileVideo :size="16" />A 机位 · {{ width }} × {{ height }} · {{ duration.toFixed(2) }} 秒 · 请人工确认帧率</p>

          <template v-if="dualCamera">
            <label class="public-video-drop secondary-video-drop">
              <Upload :size="26" />
              <strong>{{ secondaryFile?.name || '选择 B 机位辅原片 *' }}</strong>
              <span>{{ secondaryFile ? `${(secondaryFile.size / 1024 / 1024).toFixed(1)} MB` : '必须与 A 机位来自同一次试游' }}</span>
              <input type="file" accept="video/*" required @change="chooseSecondaryVideo" />
            </label>
            <video v-if="secondaryVideoUrl" :src="secondaryVideoUrl" controls preload="metadata" @loadedmetadata="readSecondaryMetadata"></video>
            <p v-if="secondaryMetadataReady" class="video-metadata"><FileVideo :size="16" />B 机位 · {{ secondaryWidth }} × {{ secondaryHeight }} · {{ secondaryDuration.toFixed(2) }} 秒 · 请人工确认帧率</p>
          </template>

          <div class="public-form-grid">
            <label>提交人称呼 *<input v-model.trim="form.submitterName" required maxlength="120" /></label>
            <label>微信 / 电话 / 邮箱 *<input v-model.trim="form.contact" required maxlength="255" /></label>
            <label>运动员姓名或代号<input v-model.trim="form.athleteAlias" maxlength="120" placeholder="建议公众页面使用代号" /></label>
            <label>赛事 / 测试名称<input v-model.trim="form.eventName" maxlength="160" /></label>
            <label>泳姿
              <select v-model="form.stroke"><option value="freestyle">自由泳</option><option value="backstroke">仰泳</option><option value="breaststroke">蛙泳</option><option value="butterfly">蝶泳</option><option value="medley">混合泳</option></select>
            </label>
            <label>比赛距离（米）<input v-model.number="form.raceDistanceM" type="number" min="25" max="1500" step="25" /></label>
            <label>希望得到
              <select v-model="form.serviceScope"><option value="both">表现 + 技术综合报告</option><option value="performance">比赛表现报告</option><option value="technique">专项技术报告</option></select>
            </label>
            <label>池型
              <select v-model="form.course"><option value="LCM">50 米池</option><option value="SCM">25 米池</option><option value="SCY">25 码池</option></select>
            </label>
            <label>主要机位
              <select v-model="form.cameraView"><option value="side">水面侧视</option><option value="oblique">看台斜视</option><option value="underwater_side">水下侧视</option><option value="front">正面</option><option value="overhead">俯视</option><option value="unknown">不确定</option></select>
            </label>
            <label>视频帧率（fps）*<input v-model.number="form.fps" type="number" min="1" max="240" required /></label>
            <label v-if="dualCamera">B 机位
              <select v-model="form.secondaryCameraView"><option value="oblique">看台斜视</option><option value="side">水面侧视</option><option value="front">起点 / 到边正面</option><option value="overhead">俯视</option><option value="unknown">不确定</option></select>
            </label>
            <label v-if="dualCamera">B 机位帧率（fps）*<input v-model.number="form.secondaryFps" type="number" min="1" max="240" required /></label>
          </div>
          <label>补充说明<textarea v-model.trim="form.notes" rows="4" maxlength="2000" placeholder="例如：重点看出发、35 米后速度下降、最后 15 米冲刺。" /></label>

          <fieldset class="public-consent-box">
            <legend>素材与使用许可</legend>
            <label><input v-model="form.dataRightsConfirmed" type="checkbox" />我确认有权提交并授权本次报告服务使用该视频。*</label>
            <label><input v-model="form.athleteConsentConfirmed" type="checkbox" />我确认运动员本人或监护人已同意分析。*</label>
            <label><input v-model="form.privacyNoticeAccepted" type="checkbox" />我知悉原片与联系方式仅供受权专业人员处理，报告公开需另行授权。*</label>
            <label><input v-model="form.trainingOptIn" type="checkbox" />可选：同意把去标识化、已复核标注用于训练 TOPSWIM 模型。</label>
          </fieldset>

          <p v-if="error" class="public-submit-error">{{ error }}</p>
          <button class="button button-primary public-submit-button" type="submit" :disabled="!canSubmit">
            {{ state === 'submitting' ? '正在上传，请勿关闭页面…' : '提交给专业团队' }}
          </button>
        </form>

        <aside class="public-upload-aside">
          <div><ShieldCheck :size="23" /><h3>报告边界先于数值</h3><p>距离没有标定、身体被遮挡或水下腿不可见时，报告会写“不可测量”，不会补造数据。</p></div>
          <div><FileVideo :size="23" /><h3>原片不在公开网站展示</h3><p>公众页面只负责提交。视频内容与联系方式仅专业账号可见。</p></div>
          <div><CheckCircle2 :size="23" /><h3>训练授权可单独选择</h3><p>不勾选训练授权，不影响购买报告与人工服务。</p></div>
          <div><FileVideo :size="23" /><h3>双机位按共同事件同步</h3><p>A 机位给出事件时间线，B 机位只作复核。必须保留共同闪光、起跳信号或同一动作事件。</p></div>
        </aside>
      </div>
    </section>

    <div v-if="receipt" class="submission-success" role="dialog" aria-modal="true" aria-label="视频提交成功">
      <div>
        <CheckCircle2 :size="34" />
        <p class="eyebrow">SUBMISSION RECEIVED</p>
        <h2>视频已进入专业工作队列</h2>
        <p>请保存以下编号。专业人员会按你留下的联系方式确认画面范围、报价和交付时间。</p>
        <dl><div><dt>提交编号</dt><dd>{{ receipt.submission_id }}</dd></div><div><dt>查询凭证</dt><dd>{{ receipt.receipt_code }}</dd></div></dl>
        <RouterLink class="button button-primary" to="/report/demo">查看报告结构</RouterLink>
      </div>
    </div>
  </div>
</template>
