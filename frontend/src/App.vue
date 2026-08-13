<script setup lang="ts">
import { RouterView } from 'vue-router'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import SiteFooter from './components/SiteFooter.vue'
import SiteHeader from './components/SiteHeader.vue'

const route = useRoute()
const professionalLayout = computed(() => Boolean(route.meta.professionalLayout))
</script>

<template>
  <div class="site-shell">
    <SiteHeader v-if="!professionalLayout" />
    <RouterView />
    <SiteFooter v-if="!professionalLayout" />
  </div>
</template>
