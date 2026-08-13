<script setup lang="ts">
import { Menu, X } from '@lucide/vue'
import { ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import BrandMark from './BrandMark.vue'

const route = useRoute()
const menuOpen = ref(false)

const navigation = [
  { label: '整体', to: '/' },
  { label: '运动表现分析', to: '/performance' },
  { label: '专项技术评估', to: '/technique' },
  { label: '定制服务', to: '/services' },
  { label: '联系我们', to: '/contact' },
]

watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false
  },
)
</script>

<template>
  <header class="site-header">
    <div class="header-inner">
      <RouterLink class="brand" to="/" aria-label="TOPSWIM LAB 首页">
        <BrandMark />
        <span class="brand-copy">
          <strong>TOPSWIM</strong>
          <small>LAB</small>
        </span>
      </RouterLink>

      <nav :class="{ open: menuOpen }" aria-label="主导航">
        <RouterLink
          v-for="item in navigation"
          :key="item.to"
          :to="item.to"
          :exact-active-class="item.to === '/' ? 'router-link-active' : undefined"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <RouterLink class="header-action" to="/submit">上传视频</RouterLink>

      <button
        class="menu-button"
        type="button"
        :aria-expanded="menuOpen"
        aria-label="切换导航菜单"
        @click="menuOpen = !menuOpen"
      >
        <X v-if="menuOpen" :size="22" />
        <Menu v-else :size="22" />
      </button>
    </div>
  </header>
</template>
