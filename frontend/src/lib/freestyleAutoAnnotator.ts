export type ScanPosePoint = {
  x: number | null
  y: number | null
  confidence: number
}

export type ScanPoseFrame = {
  frame_index: number
  timestamp_s: number
  points: Record<string, ScanPosePoint>
}

export type AutoEventCandidate = {
  event_id: string
  representative_frame: number
  confidence: number
  status: 'estimated'
  visibility: 'visible' | 'partly_occluded'
  source: 'model'
  reason: string
}

type Direction = 'left' | 'right'
type Side = 'L' | 'R'
type EntryCandidate = {
  frame: ScanPoseFrame
  method: 'waterline_crossing' | 'trajectory_turn'
}

const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0

function point(frame: ScanPoseFrame, name: string) {
  const value = frame.points[name]
  return value?.x == null || value.y == null || value.confidence < 0.45 ? null : value
}

function localExtreme(
  frames: ScanPoseFrame[],
  start: number,
  end: number,
  score: (frame: ScanPoseFrame) => number | null,
  mode: 'min' | 'max',
) {
  let selected: { frame: ScanPoseFrame; score: number } | null = null
  for (const frame of frames) {
    if (frame.timestamp_s < start || frame.timestamp_s > end) continue
    const value = score(frame)
    if (value == null) continue
    if (
      !selected ||
      (mode === 'min' && value < selected.score) ||
      (mode === 'max' && value > selected.score)
    ) {
      selected = { frame, score: value }
    }
  }
  return selected?.frame ?? null
}

function detectEntries(
  frames: ScanPoseFrame[],
  side: Side,
  waterline: number,
): EntryCandidate[] {
  const wristName = `wrist_${side}`
  const candidates: EntryCandidate[] = []
  let lastTime = -Infinity

  for (let index = 1; index < frames.length; index += 1) {
    const previous = point(frames[index - 1], wristName)
    const current = point(frames[index], wristName)
    if (!previous || !current) continue

    const crossedDownward =
      previous.y! < waterline - 0.012 &&
      current.y! >= waterline - 0.004 &&
      current.y! - previous.y! > 0.006
    if (crossedDownward && frames[index].timestamp_s - lastTime >= 0.65) {
      candidates.push({ frame: frames[index], method: 'waterline_crossing' })
      lastTime = frames[index].timestamp_s
    }
  }

  // A fixed waterline can miss a swimmer when the camera is tilted or cropped. In that
  // case, propose low-confidence wrist trajectory turns instead of returning no review
  // targets. They remain estimates and never become confirmed events automatically.
  if (candidates.length < 2) {
    lastTime = -Infinity
    for (let index = 2; index < frames.length - 2; index += 1) {
      const previous = point(frames[index - 2], wristName)
      const current = point(frames[index], wristName)
      const next = point(frames[index + 2], wristName)
      if (!previous || !current || !next) continue
      const downwardBefore = current.y! - previous.y! > 0.012
      const upwardAfter = next.y! - current.y! < -0.012
      const nearVisibleSurface = Math.abs(current.y! - waterline) <= 0.2
      if (
        downwardBefore &&
        upwardAfter &&
        nearVisibleSurface &&
        frames[index].timestamp_s - lastTime >= 0.65
      ) {
        candidates.push({ frame: frames[index], method: 'trajectory_turn' })
        lastTime = frames[index].timestamp_s
      }
    }
  }
  return candidates
}

function bodyRelativeX(frame: ScanPoseFrame, side: Side) {
  const wrist = point(frame, `wrist_${side}`)
  const shoulder = point(frame, `shoulder_${side}`)
  return wrist && shoulder ? wrist.x! - shoulder.x! : null
}

function candidate(
  eventId: string,
  frame: ScanPoseFrame,
  pointName: string,
  confidenceScale: number,
  reason: string,
): AutoEventCandidate {
  const confidence = Math.min(0.99, (frame.points[pointName]?.confidence ?? 0) * confidenceScale)
  return {
    event_id: eventId,
    representative_frame: frame.frame_index,
    confidence,
    status: 'estimated',
    visibility: confidence >= 0.6 ? 'visible' : 'partly_occluded',
    source: 'model',
    reason,
  }
}

export function detectFreestyleEvents(
  frames: ScanPoseFrame[],
  waterline: number,
  direction: Direction,
) {
  const detected: AutoEventCandidate[] = []
  const forwardMode = direction === 'right' ? 'max' : 'min'
  const backwardMode = direction === 'right' ? 'min' : 'max'

  for (const side of ['L', 'R'] as Side[]) {
    const wristName = `wrist_${side}`
    const entries = detectEntries(frames, side, waterline)
    entries.forEach(({ frame: entry, method }) => {
      detected.push(
        candidate(
          `cycle.entry_${side}`,
          entry,
          wristName,
          method === 'waterline_crossing' ? 0.92 : 0.58,
          method === 'waterline_crossing'
            ? '手腕轨迹向下穿过人工水线的自动候选；须逐帧确认实际触水。'
            : '未稳定穿过人工水线时，以手腕下行转上行的轨迹转折提出低置信度候选；须逐帧确认实际触水。',
        ),
      )
    })

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index].frame
      const nextEntry = entries[index + 1]?.frame
      const cycleEnd = nextEntry?.timestamp_s ?? entry.timestamp_s + 2.2

      const catchFrame = localExtreme(
        frames,
        entry.timestamp_s + 0.08,
        Math.min(cycleEnd, entry.timestamp_s + 0.75),
        (frame) => bodyRelativeX(frame, side),
        forwardMode,
      )
      if (catchFrame) {
        detected.push(
          candidate(
            `cycle.catch_${side}`,
            catchFrame,
            wristName,
            0.62,
            '入水后手腕相对肩的最前位置；水面侧拍下仅为低置信度抓水估算。',
          ),
        )
      }

      const pullEndFrame = catchFrame
        ? localExtreme(
            frames,
            catchFrame.timestamp_s + 0.12,
            Math.min(cycleEnd, catchFrame.timestamp_s + 1.25),
            (frame) => bodyRelativeX(frame, side),
            backwardMode,
          )
        : null
      if (pullEndFrame) {
        detected.push(
          candidate(
            `cycle.pull_end_${side}`,
            pullEndFrame,
            wristName,
            0.55,
            '抓水候选后手腕相对肩的最后方位置；受水下遮挡影响，必须人工复核。',
          ),
        )
      }

      if (nextEntry) {
        const recoveryFrame = localExtreme(
          frames,
          Math.max(entry.timestamp_s + 0.35, pullEndFrame?.timestamp_s ?? 0),
          nextEntry.timestamp_s - 0.05,
          (frame) => point(frame, wristName)?.y ?? null,
          'min',
        )
        if (recoveryFrame) {
          detected.push(
            candidate(
              `cycle.recovery_reference_${side}`,
              recoveryFrame,
              wristName,
              0.82,
              '相邻同侧入水之间手腕的最高可见位置。',
            ),
          )
        }
      }
    }
  }

  return detected.sort(
    (left, right) => left.representative_frame - right.representative_frame,
  )
}

export function cycleSummary(
  candidates: Array<{ event_id: string; representative_frame: number | null }>,
  fps: number,
) {
  const durations: number[] = []
  for (const side of ['L', 'R']) {
    const frames = candidates
      .filter(
        (item) =>
          item.event_id === `cycle.entry_${side}` && item.representative_frame != null,
      )
      .map((item) => item.representative_frame!)
      .sort((a, b) => a - b)
    for (let index = 1; index < frames.length; index += 1) {
      durations.push((frames[index] - frames[index - 1]) / fps)
    }
  }
  const mean = average(durations)
  const variance = average(durations.map((duration) => (duration - mean) ** 2))
  return {
    validCycles: durations.length,
    meanCycleS: mean || null,
    strokeRate: mean ? 60 / mean : null,
    cycleCv: mean && durations.length >= 3 ? (Math.sqrt(variance) / mean) * 100 : null,
  }
}
