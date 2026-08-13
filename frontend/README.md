# TOPSWIM LAB Frontend

Vue 3、Vite 和 TypeScript 实现的 TOPSWIM LAB 前端网站。

## 页面

- `/`：整体介绍（融合原产品介绍）
- `/submit`：任何人可提交视频的公众服务渠道；训练授权单独选择
- `/analyze`：兼容地址，跳转到公众视频提交页
- `/report/demo`：男子 200 米自由泳九模块演示报告
- `/performance`：运动表现分析
- `/technique`：专项技术评估
- `/services`：定制服务
- `/contact`：联系我们
- `/professional/login`：工作人员账号登录
- `/professional/workbench`：受保护的视频、标点、关键帧、复核和报告工作台
- `/professional/report/:reportId`：受保护的 16:9 可打印技术报告
- `/internal/review`：兼容地址，跳转到专业工作台
- `/video-review.html`（或部署后的 `/video-review`）：可交给复核人员使用的水下侧视
  视频复核通道，包含中文七步教程；视频只在浏览器本地读取

旧地址 `/product` 和 `/analysis` 仅保留为兼容跳转，分别指向 `/` 和
`/technique`。

## 信息架构

- 运动表现分析：面向测试与比赛，按出发、途中游、转身、到边四个阶段输出
  时间、距离、速度和节奏数据。
- 专项技术评估：分别评估出发、转身、途中游；途中游按自由泳、仰泳、蛙泳、
  蝶泳配置不同事件链、运动学指标和可见度条件。
- 证据原则：AI 原始预测、用户修正、派生指标分别保存；不可见或缺少标定时
  明确标记为不可测量。

## 本地开发

```bash
npm install
npm run dev
```

## 构建

```bash
npm run build
```

构建产物是 `dist/`。Cloudflare Pages 使用构建命令 `npm run build`、输出目录
`dist`；Vercel 使用仓库内 `vercel.json`。两者均会提供免费二级域名。

公开网站提供样例报告、方法边界、服务咨询和匿名视频提交。公众只能得到提交编号
与查询凭证；联系方式、原片和任务队列仅专业账号可见。专业工作台支持公众任务
读取、本地视频预览、报告标注点、骨架人工修正、关键帧角色、三步复核和版本化
报告。官方标准和目标分段均由 Django API 提供，不硬编码在 Vue 组件中。

旧整段姿态扫描、时序候选、关键点拖动、指标门控和标注 JSON 导出保留在内部
Review 页面。本地文件只有专业人员明确保存后才进入 `VideoAsset`；公众提交则在
勾选素材权利、运动员许可和隐私说明后直接进入受保护的视频资产与专业任务队列。
