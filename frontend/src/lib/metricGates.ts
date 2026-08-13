import type { MetricDefinition } from './ontology'

export interface MeasurementFacts {
  cameraView: string
  calibrated: boolean
  eventCounts: Record<string, number>
  posePointCounts: Record<string, number>
  visibleKickBeats: number
  validCycles: number
  visibleBreaths: number
  repeatedDeviationCycles: number
  intervalDistanceM: number
  intervalDurationS: number
}

export interface GateResult {
  status: 'ready' | 'not_measurable'
  reason: string
}

const eventCount = (facts: MeasurementFacts, eventId: string) => facts.eventCounts[eventId] ?? 0
const hasPoints = (facts: MeasurementFacts, points: string[]) =>
  points.every((point) => (facts.posePointCounts[point] ?? 0) >= 1)

export function evaluateMetric(metric: MetricDefinition, facts: MeasurementFacts): GateResult {
  const implementedMetricIds = new Set([
    'split_time',
    'start_15m_time',
    'race_gate_split_time',
    'mean_velocity',
    'stroke_rate',
    'stroke_count',
    'stroke_length',
    'stroke_index',
    'cycle_cv',
    'pacing_cv',
    'breathing_frequency',
    'underwater_kick_count',
    'underwater_kick_frequency',
    'wall_contact_time',
    'turn_5m_in_time',
    'turn_5m_out_time',
    'turn_15m_time',
    'finish_5m_time',
    'finish_15m_time',
    'finish_25m_time',
    'entry_angle',
    'body_incidence_angle_2d',
    'head_trunk_alignment_2d',
    'arm_trunk_angle_2d',
    'elbow_angle_2d',
    'hip_angle_2d',
    'knee_angle_2d',
    'joint_angle',
  ])
  if (!implementedMetricIds.has(metric.metric_id)) {
    return {
      status: 'not_measurable',
      reason: '本体已预留该指标，但当前半自动版本尚未实现其完整输入与计算链。',
    }
  }
  const needsCalibration = new Set([
    'mean_velocity',
    'stroke_length',
    'stroke_index',
    'speed_decay',
    'sr_sl_coupling',
    'intracycle_velocity_variation',
    'breakout_distance',
    'entry_distance',
    'takeoff_angle',
  ])
  if (needsCalibration.has(metric.metric_id) && !facts.calibrated) {
    return { status: 'not_measurable', reason: '缺少当前画面范围内的物理距离标定。' }
  }
  const requiredEvents: Record<string, string[]> = {
    start_15m_time: ['start.signal_onset', 'start.cross_15m_head'],
    turn_5m_in_time: ['turn.cross_5m_in', 'turn.contact_wall'],
    turn_5m_out_time: ['turn.contact_wall', 'turn.cross_5m_out'],
    turn_15m_time: ['turn.cross_5m_in', 'turn.cross_10m_out'],
    wall_contact_time: ['turn.feet_contact_wall', 'turn.last_contact_wall'],
    finish_5m_time: ['finish.cross_5m_in', 'finish.wall_contact'],
    finish_15m_time: ['finish.cross_15m_in', 'finish.wall_contact'],
    finish_25m_time: ['finish.cross_25m_in', 'finish.wall_contact'],
    finish_glide_time: ['finish.last_stroke_onset', 'finish.wall_contact'],
  }
  if (
    metric.metric_id in requiredEvents &&
    !requiredEvents[metric.metric_id].every((eventId) => eventCount(facts, eventId) > 0)
  ) {
    return {
      status: 'not_measurable',
      reason: `缺少成对的报告标注点：${requiredEvents[metric.metric_id].join('、')}。`,
    }
  }
  const positionedEventCount = Object.values(facts.eventCounts).reduce(
    (sum, count) => sum + count,
    0,
  )
  if (metric.metric_id === 'split_time' && positionedEventCount < 2) {
    return { status: 'not_measurable', reason: '至少需要两个已定位报告标注点。' }
  }
  if (metric.metric_id === 'race_gate_split_time') {
    const gateCount = [
      'start.cross_15m_head',
      'race.cross_25m_head',
      'race.cross_35m_head',
      'race.cross_50m_head',
    ].filter((eventId) => eventCount(facts, eventId) > 0).length
    if (!eventCount(facts, 'start.signal_onset') || gateCount < 1) {
      return { status: 'not_measurable', reason: '需要出发信号和至少一个已确认距离节点。' }
    }
  }
  if (metric.metric_id === 'stroke_count' && facts.validCycles < 1) {
    return { status: 'not_measurable', reason: '至少需要一个同侧完整划水周期。' }
  }
  if (
    ['mean_velocity', 'stroke_length', 'stroke_index'].includes(metric.metric_id) &&
    (facts.intervalDistanceM <= 0 || facts.intervalDurationS <= 0)
  ) {
    return {
      status: 'not_measurable',
      reason: '需要填写该分析区间的真实游进距离，并选定有效起止时间。',
    }
  }
  if (metric.metric_id === 'breakout_distance') {
    if (!eventCount(facts, 'start.head_breakout') && !eventCount(facts, 'turn.head_breakout')) {
      return { status: 'not_measurable', reason: '缺少已确认的出水标注点。' }
    }
  }
  if (metric.metric_id === 'entry_distance' && !eventCount(facts, 'start.first_water_contact')) {
    return { status: 'not_measurable', reason: '缺少已确认的首次触水标注点。' }
  }
  if (metric.metric_id === 'pacing_cv') {
    const gateCount = [
      'start.cross_15m_head',
      'race.cross_25m_head',
      'race.cross_35m_head',
      'race.cross_50m_head',
    ].filter((eventId) => eventCount(facts, eventId) > 0).length
    if (!eventCount(facts, 'start.signal_onset') || gateCount < 3) {
      return { status: 'not_measurable', reason: '至少需要三个连续分段时间才能计算配速变异。' }
    }
  }
  if (
    ['speed_retention', 'stroke_length_retention', 'stroke_rate_change', 'stroke_index_retention'].includes(
      metric.metric_id,
    )
  ) {
    return {
      status: 'not_measurable',
      reason: '需要前段与后段两个独立、同口径的速度和划水周期窗口。',
    }
  }
  if (metric.metric_id === 'phase_ratio') {
    return { status: 'not_measurable', reason: '需要完整比赛总时间和该阶段的成对边界事件。' }
  }
  if (['underwater_kick_count', 'underwater_kick_frequency'].includes(metric.metric_id)) {
    if (!facts.cameraView.startsWith('underwater') || facts.visibleKickBeats < 1) {
      return {
        status: 'not_measurable',
        reason: '当前不是有效水下机位，禁止由水花或身体晃动推测水下腿。',
      }
    }
    if (metric.metric_id === 'underwater_kick_frequency' && facts.visibleKickBeats < 2) {
      return { status: 'not_measurable', reason: '至少需要两个已确认水下腿节拍和时间窗口。' }
    }
  }
  if (metric.metric_id === 'stroke_rate' && facts.validCycles < 2) {
    return { status: 'not_measurable', reason: '至少需要 2 个同侧完整周期。' }
  }
  if (metric.metric_id === 'cycle_cv' && facts.validCycles < 3) {
    return { status: 'not_measurable', reason: '至少需要 3 个有效周期才能计算稳定性。' }
  }
  if (
    metric.metric_id === 'left_right_timing_asymmetry' &&
    (!eventCount(facts, 'cycle.entry_L') || !eventCount(facts, 'cycle.entry_R'))
  ) {
    return { status: 'not_measurable', reason: '缺少左右同源事件，不能计算双侧时序差。' }
  }
  if (metric.metric_id === 'breathing_frequency' && facts.visibleBreaths < 1) {
    return { status: 'not_measurable', reason: '未确认可见呼吸峰值。' }
  }
  if (metric.metric_id === 'entry_width' && facts.cameraView === 'side') {
    return { status: 'not_measurable', reason: '纯侧拍不能可靠测量横向入水宽度，需正面或俯视机位。' }
  }
  if (['shoulder_roll', 'hip_roll'].includes(metric.metric_id) && facts.cameraView === 'side') {
    return {
      status: 'not_measurable',
      reason: '单侧二维投影不能可靠恢复绕身体纵轴的真实转动。',
    }
  }
  const projectedAnglePoints: Record<string, string[]> = {
    entry_angle: ['shoulder_center', 'pelvis_center'],
    body_incidence_angle_2d: ['shoulder_center', 'pelvis_center'],
    head_trunk_alignment_2d: ['head_center', 'shoulder_center', 'pelvis_center'],
  }
  if (metric.metric_id in projectedAnglePoints) {
    if (!['side', 'underwater_side'].includes(facts.cameraView)) {
      return {
        status: 'not_measurable',
        reason: '该二维投影角只在接近矢状面的侧视机位成立。',
      }
    }
    if (!hasPoints(facts, projectedAnglePoints[metric.metric_id])) {
      return { status: 'not_measurable', reason: '所需二维关键点未同时达到可见阈值。' }
    }
  }
  const sideAngleTriplets: Record<string, [string, string, string]> = {
    arm_trunk_angle_2d: ['elbow', 'shoulder', 'hip'],
    elbow_angle_2d: ['shoulder', 'elbow', 'wrist'],
    hip_angle_2d: ['shoulder', 'hip', 'knee'],
    knee_angle_2d: ['hip', 'knee', 'ankle'],
  }
  if (metric.metric_id in sideAngleTriplets) {
    if (!['side', 'underwater_side'].includes(facts.cameraView)) {
      return {
        status: 'not_measurable',
        reason: '该二维投影角只在接近矢状面的侧视机位成立。',
      }
    }
    const names = sideAngleTriplets[metric.metric_id]
    const hasSide = ['L', 'R'].some((side) =>
      hasPoints(facts, names.map((name) => `${name}_${side}`)),
    )
    if (!hasSide) {
      return { status: 'not_measurable', reason: '任一侧所需的三个关键点未同时可见。' }
    }
  }
  if (
    metric.metric_id === 'elbow_angle_catch' &&
    !hasPoints(facts, ['shoulder_L', 'elbow_L', 'wrist_L'])
  ) {
    return { status: 'not_measurable', reason: '抓水帧的肩、肘、腕未同时达到可见阈值。' }
  }
  if (
    metric.metric_id === 'risk_movement_exposure' &&
    (facts.validCycles < 3 || facts.repeatedDeviationCycles < 3)
  ) {
    return {
      status: 'not_measurable',
      reason: '至少 3 个有效周期重复出现同类偏差才提示动作暴露；不作伤病诊断。',
    }
  }
  return { status: 'ready', reason: '所需事件、关键点和采集条件已经满足，可以按统一指标公式计算。' }
}
