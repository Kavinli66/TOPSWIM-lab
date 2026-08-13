<script setup lang="ts">
import { Camera, CheckCircle2, ClipboardCheck, Download, FileVideo, LogOut, ShieldAlert } from '@lucide/vue'
import { useRouter } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { auditState, logoutProfessional } from '../lib/audit'

const router = useRouter()

async function signOut() {
  await logoutProfessional()
  await router.replace('/professional/login')
}
</script>

<template>
  <div class="page internal-review-page pilot-guide-page">
    <header class="professional-app-header">
      <div><BrandMark /><span><strong>TOPSWIM LAB</strong><small>20 人双机位试点</small></span></div>
      <nav>
        <RouterLink to="/professional/workbench">进入工作台</RouterLink>
        <span>{{ auditState.username || '专业人员' }}</span>
        <button type="button" @click="signOut"><LogOut :size="15" />退出</button>
      </nav>
    </header>

    <main class="pilot-guide-shell">
      <section class="pilot-guide-hero">
        <div>
          <p class="eyebrow">PILOT RUNBOOK · 2026-08-16</p>
          <h1>先跑通 20 份可复核报告，<br />再评价自动化。</h1>
          <p>50 米池 50 米自由泳优先；指定泳道、单人依次测试。A 机位是计时与标点事实源，B 机位用于遮挡复核和补充证据。</p>
        </div>
        <aside>
          <strong>Go / No-Go</strong>
          <span>两对样例已成功上传 A/B 原片</span>
          <span>至少一份完整报告已生成</span>
          <span>两机都看到同一次同步闪光</span>
          <span>编号、许可、文件名一一对应</span>
        </aside>
      </section>

      <section class="pilot-guide-grid">
        <article><Camera :size="22" /><small>CAMERA A</small><h2>固定广角，覆盖全泳道</h2><p>出发台、15/25/35/50 米参照和触壁都应可见。A 不跟拍、不变焦，所有正式成绩事件回到 A。</p></article>
        <article><FileVideo :size="22" /><small>CAMERA B</small><h2>较低侧向，优先姿态证据</h2><p>让 15–35 米的运动员足够大。B 可以交叉确认遮挡，但未同步标定时不能变成三维测量。</p></article>
        <article><CheckCircle2 :size="22" /><small>SYNC</small><h2>每次试游前共同闪光</h2><p>A/B 分别停到闪光第一帧，记录 B−A 偏移；触壁后再查漂移。60 fps 时两帧约 33 ms。</p></article>
        <article><ClipboardCheck :size="22" /><small>REPORT</small><h2>标点、骨架、二审再出报告</h2><p>出发—途中游—到边顺序标点；关键骨架逐点确认。完整、部分和需补拍三种状态都可以形成清晰交付。</p></article>
      </section>

      <section class="pilot-countdown">
        <header><p class="eyebrow">THREE-DAY COUNTDOWN</p><h2>三天只做会直接降低试点失败率的事</h2></header>
        <ol>
          <li><span>D−3</span><div><strong>冻结协议和身份表</strong><p>自由泳、统一距离、P001–P020、训练授权单独选择；指定泳道和专业账号。</p></div></li>
          <li><span>D−2</span><div><strong>勘景并完成两份样例报告</strong><p>统一 50/60 fps、保留音频、固定焦点曝光；两对原片必须跑完整闭环。</p></div></li>
          <li><span>D−1</span><div><strong>三人彩排和停止条件演练</strong><p>从签到到报告计时；两名复核者独立标 5 个事件，打印清单，准备 3 倍存储。</p></div></li>
          <li><span>D0</span><div><strong>每人四分钟，现场立即 QC</strong><p>报号—复诵—两机录制—共同闪光—试游—回放—补拍判定—双份备份。</p></div></li>
        </ol>
      </section>

      <section class="pilot-stop-card">
        <ShieldAlert :size="25" />
        <div><h2>出现这些情况立即停</h2><p>缺许可或身份不明；A/B 编号不一致；两机看不到共同事件；A 缺失关键区间；存储不足；脚架、供电或看台通道不安全；邻道遮挡导致目标无法辨认。</p></div>
      </section>

      <section class="pilot-actions">
        <RouterLink class="button button-primary" to="/submit">进入双机位上传</RouterLink>
        <RouterLink class="button button-secondary" to="/professional/workbench">进入专业工作台</RouterLink>
        <a class="button button-secondary" href="/pilot/topswim-pilot-20-manifest.csv" download><Download :size="16" />下载 20 人清单</a>
      </section>
    </main>
  </div>
</template>
