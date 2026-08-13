import { createRouter, createWebHistory } from 'vue-router'

import { getProfessionalSession } from '../lib/audit'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
      meta: { title: '首页' },
    },
    {
      path: '/performance',
      name: 'performance',
      component: () => import('../views/PerformanceView.vue'),
      meta: { title: '运动表现分析' },
    },
    {
      path: '/analyze',
      redirect: '/submit',
    },
    {
      path: '/submit',
      name: 'public-submit',
      component: () => import('../views/PublicSubmitView.vue'),
      meta: { title: '上传视频' },
    },
    {
      path: '/express',
      name: 'express-analysis',
      component: () => import('../views/ExpressAnalysisView.vue'),
      meta: { title: '加急本地分析', professionalLayout: true },
    },
    {
      path: '/express/report',
      name: 'express-report',
      component: () => import('../views/ExpressReportView.vue'),
      meta: { title: '加急分析报告', professionalLayout: true },
    },
    {
      path: '/report/demo',
      name: 'demo-report',
      component: () => import('../views/DemoReportView.vue'),
      meta: { title: '200 米自由泳演示报告' },
    },
    {
      path: '/internal/review',
      redirect: '/professional/workbench',
    },
    {
      path: '/professional/login',
      name: 'professional-login',
      component: () => import('../views/ProfessionalLoginView.vue'),
      meta: { title: '专业人员登录', professionalLayout: true },
    },
    {
      path: '/professional/workbench',
      name: 'professional-workbench',
      component: () => import('../views/InternalReviewView.vue'),
      meta: { title: '专业工作台', professionalLayout: true, requiresProfessional: true },
    },
    {
      path: '/professional/pilot-guide',
      name: 'professional-pilot-guide',
      component: () => import('../views/PilotGuideView.vue'),
      meta: { title: '20 人试点速查', professionalLayout: true, requiresProfessional: true },
    },
    {
      path: '/professional/report/:reportId',
      name: 'professional-report',
      component: () => import('../views/ProfessionalReportView.vue'),
      meta: { title: '专业报告', professionalLayout: true, requiresProfessional: true },
    },
    {
      path: '/technique',
      name: 'technique',
      component: () => import('../views/TechniqueView.vue'),
      meta: { title: '专项技术评估' },
    },
    {
      path: '/services',
      name: 'services',
      component: () => import('../views/ServicesView.vue'),
      meta: { title: '定制服务' },
    },
    {
      path: '/contact',
      name: 'contact',
      component: () => import('../views/ContactView.vue'),
      meta: { title: '联系我们' },
    },
    {
      path: '/product',
      redirect: '/',
    },
    {
      path: '/analysis',
      redirect: '/technique',
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.beforeEach(async (to) => {
  if (!to.meta.requiresProfessional) return true
  try {
    const session = await getProfessionalSession()
    if (session.is_professional) return true
  } catch {
    // The login page will show the actionable connection error.
  }
  return { path: '/professional/login', query: { redirect: to.fullPath } }
})

router.afterEach((to) => {
  const section = typeof to.meta.title === 'string' ? `${to.meta.title}｜` : ''
  document.title = `${section}TOPSWIM LAB`
})

export default router
