export type PerformanceStage = {
  id: 'start' | 'clean-swim' | 'turn' | 'finish'
  index: string
  name: string
  english: string
  purpose: string
  events: string[]
  metrics: string[]
  conditions: string
}

export type TechniqueModule = {
  id: 'start-technique' | 'turn-technique' | 'clean-swim-technique'
  index: string
  name: string
  english: string
  question: string
  eventChain: string[]
  kinematics: string[]
  boundary: string
}

export type StrokeMetricSet = {
  id: 'freestyle' | 'backstroke' | 'breaststroke' | 'butterfly'
  name: string
  english: string
  phases: string
  metrics: string[]
  visibilityRule: string
}

export const performanceStages: PerformanceStage[] = [
  {
    id: 'start',
    index: '01',
    name: '出发',
    english: '出发阶段',
    purpose: '量化发令至入水、破水与前 15 米的时间结构。',
    events: ['发令', '双脚离台', '指尖入水', '头部破水', '15 米过线'],
    metrics: ['反应段时间', '腾空时间', '破水时间 / 距离', '15 米分段', '阶段速度'],
    conditions: '15 米和破水距离必须有可标定参照；水下动作不可见时不推断。',
  },
  {
    id: 'clean-swim',
    index: '02',
    name: '途中游',
    english: '途中游阶段',
    purpose: '描述各泳段的速度、节奏与稳定性，而不是评价单个姿势好坏。',
    events: ['泳段起点', '周期边界', '呼吸事件', '分段过线', '泳段终点'],
    metrics: ['分段时间', '平均 / 峰值速度', '划频与划数', '周期变异', '呼吸频率', '速度衰减'],
    conditions: '划幅需要距离标定；多人比赛视频必须锁定同一泳道和运动员。',
  },
  {
    id: 'turn',
    index: '03',
    name: '转身',
    english: '转身阶段',
    purpose: '量化进壁、触壁 / 旋转、蹬壁、破水和第一划的阶段损失。',
    events: ['5 米进壁', '触壁 / 旋转启动', '双脚触壁', '蹬壁离开', '头部破水', '第一划'],
    metrics: ['5 米进壁时间', '壁上转换时间', '蹬壁至破水', '转身 15 米分段', '前后速度保持'],
    conditions: '不同泳姿使用不同触壁和旋转事件定义，不能共用一套时间链。',
  },
  {
    id: 'finish',
    index: '04',
    name: '到边',
    english: '到边阶段',
    purpose: '评估最后泳段的节奏变化、最后 5 米策略和实际触壁时刻。',
    events: ['最后 10 米', '最后 5 米', '最后一次完整划水', '伸臂到边', '首次触壁'],
    metrics: ['最后 10 / 5 米分段', '末段速度衰减', '最后周期长度', '最后一划至触壁时间', '到边时机'],
    conditions: '触壁以身体首次有效接触为准；镜头遮挡时只保留可确认事件。',
  },
]

export const techniqueModules: TechniqueModule[] = [
  {
    id: 'start-technique',
    index: '01',
    name: '出发技术评估',
    english: '出发专项',
    question: '离台、腾空、入水与流线是否形成连续的水平推进？',
    eventChain: ['预备姿态', '发令', '离台', '腾空峰值', '指尖入水', '身体入水', '流线建立', '破水'],
    kinematics: ['预备膝 / 髋角', '躯干前倾角', '离台方向角', '入水角', '入水时身体线型角', '流线对齐度'],
    boundary: '单侧机位只输出二维投影角；出发台被遮挡时不输出关节角。',
  },
  {
    id: 'turn-technique',
    index: '02',
    name: '转身技术评估',
    english: '转身专项',
    question: '进壁距离、旋转姿态、脚位和蹬壁方向是否减少速度损失？',
    eventChain: ['最后一划', '触壁 / 翻转启动', '旋转中点', '双脚触壁', '最大屈曲', '蹬壁', '流线', '破水'],
    kinematics: ['进壁距离', '髋 / 膝最大屈曲角', '双脚落点高度 / 间距', '蹬壁方向角', '离壁身体线型角', '出水衔接空档'],
    boundary: '自由泳 / 仰泳翻滚转身与蛙泳 / 蝶泳开放式转身使用不同事件和对称性规则。',
  },
  {
    id: 'clean-swim-technique',
    index: '03',
    name: '途中游技术评估',
    english: '途中游专项',
    question: '单个动作周期的入水、支撑、推进、恢复与身体姿态是否协调？',
    eventChain: ['入水', '前端支撑', '主推进', '推水结束', '恢复', '下一周期'],
    kinematics: ['泳姿专项关节角', '左右动作对称', '身体滚转 / 波动', '手腿与呼吸时序', '周期内速度变化'],
    boundary: '关键点被水花、折射或身体遮挡时，该角度标记为不可测量。',
  },
]

export const strokeMetricSets: StrokeMetricSet[] = [
  {
    id: 'freestyle',
    name: '自由泳',
    english: '自由泳',
    phases: '入水 → 前端支撑 → 推进 → 推水结束 → 移臂恢复',
    metrics: ['手部入水横向偏移', '前端支撑肘角', '肩—髋滚转差', '推水结束位置', '左右周期时差', '呼吸侧头部偏移'],
    visibilityRule: '前臂被水花遮挡时不输出高肘角；滚转只报告侧视 / 水上视角可支持的投影量。',
  },
  {
    id: 'backstroke',
    name: '仰泳',
    english: '仰泳',
    phases: '小指入水 → 抓水 → 推水 → 出水 → 直臂恢复',
    metrics: ['入水点相对肩线', '水下抓水肘角', '肩部滚转角', '肩—髋相位差', '直臂恢复角', '头部横向稳定'],
    visibilityRule: '水下手臂不可见时不推断抓水角；头部稳定性需要稳定机位。',
  },
  {
    id: 'breaststroke',
    name: '蛙泳',
    english: '蛙泳',
    phases: '外划 → 内划 → 前伸 → 收腿 → 蹬夹 → 滑行',
    metrics: ['双臂外划对称差', '拉—送手时间', '收腿膝间距', '膝屈曲角', '手腿相位差', '滑行姿态角'],
    visibilityRule: '脚踝外旋和膝部角度只有在腿部轮廓清晰时输出，水面折射会降低置信度。',
  },
  {
    id: 'butterfly',
    name: '蝶泳',
    english: '蝶泳',
    phases: '双手入水 → 抓水 → 推水 / 第二腿 → 出水 → 双臂恢复',
    metrics: ['双手入水宽度 / 时差', '左右肘角差', '肩—髋波动相位', '推水与第二腿时间差', '恢复肩角', '呼吸周期占比'],
    visibilityRule: '双手或髋部被水花遮挡时不输出同步性结论；水下腿指标需要直接可见。',
  },
]
