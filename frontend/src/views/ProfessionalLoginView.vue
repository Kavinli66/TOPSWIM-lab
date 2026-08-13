<script setup lang="ts">
import { ArrowLeft, LockKeyhole, ShieldCheck } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { getProfessionalSession, loginProfessional } from '../lib/audit'

const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const submitting = ref(false)
const message = ref('')

onMounted(async () => {
  try {
    const session = await getProfessionalSession()
    if (session.is_professional) await router.replace('/professional/workbench')
  } catch {
    message.value = '暂时无法连接专业工作台后端，请确认 Django 服务已启动。'
  }
})

async function submit() {
  message.value = ''
  submitting.value = true
  try {
    await loginProfessional(username.value, password.value)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    await router.replace(redirect.startsWith('/professional/') ? redirect : '/professional/workbench')
  } catch (error) {
    message.value = error instanceof Error ? error.message : '登录失败。'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="professional-login-page">
    <section class="professional-login-brand">
      <RouterLink to="/" class="professional-brand-link"><ArrowLeft :size="16" />返回公开网站</RouterLink>
      <div class="professional-brand-lockup"><BrandMark /><strong>TOPSWIM LAB</strong><span>PROFESSIONAL</span></div>
      <div>
        <p class="eyebrow">受保护的专家工作区</p>
        <h1>从视频复核到报告交付，<br />保留每一次判断的证据。</h1>
        <p>原始智能候选不可覆盖；人工修正、关键帧、报告版本与训练导出均可追溯。</p>
      </div>
      <ul>
        <li><ShieldCheck :size="18" />仅授权专业人员可进入</li>
        <li><ShieldCheck :size="18" />视频需主动保存才进入服务器</li>
        <li><ShieldCheck :size="18" />复核完成后才允许生成报告</li>
      </ul>
    </section>

    <section class="professional-login-form-wrap">
      <form class="professional-login-form" @submit.prevent="submit">
        <div class="login-icon"><LockKeyhole :size="24" /></div>
        <small>PROFESSIONAL ACCESS</small>
        <h2>专业人员登录</h2>
        <p>使用由管理员创建并授予“工作人员状态”的 Django 账号。</p>
        <label>账号<input v-model.trim="username" autocomplete="username" required /></label>
        <label>密码<input v-model="password" type="password" autocomplete="current-password" required /></label>
        <p v-if="message" class="professional-login-error">{{ message }}</p>
        <button type="submit" :disabled="submitting">
          {{ submitting ? '正在验证…' : '进入专业工作台' }}
        </button>
        <small>账号权限、视频留存和报告访问由后台统一管理。</small>
      </form>
    </section>
  </main>
</template>
