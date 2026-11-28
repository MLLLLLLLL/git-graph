const DAY_MS = 86_400_000;

/** 刻度候选步长，选第一个能满足最小间距的天数。 */
const TICK_STEPS_DAYS = [1, 2, 7, 14, 30, 90, 180, 365];
const MIN_TICK_GAP_PX = 72;
const EDGE_PADDING_DAYS = 2;

export interface GanttTick {
  ms: number;
  label: string;
}

export interface TimeScale {
  startMs: number;
  endMs: number;
  width: number;
  pxPerMs: number;
  ticks: GanttTick[];
  x(ms: number): number;
}

function startOfDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function endOfDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

function formatTick(ms: number, stepDays: number): string {
  const date = new Date(ms);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  if (stepDays >= 90) {
    return `${date.getFullYear()}-${month}`;
  }
  return `${month}-${day}`;
}

/**
 * 把时间区间映射成像素坐标。起点和终点都对齐到本地日的边界，两端各留两天余量，
 * 刻度步长取第一个能保证最小间距的天数。
 */
export function buildTimeScale(params: {
  startMs: number;
  endMs: number;
  chartWidth: number;
  zoom?: number;
}): TimeScale {
  const zoom = params.zoom && params.zoom > 0 ? params.zoom : 1;
  const startMs = startOfDay(params.startMs) - EDGE_PADDING_DAYS * DAY_MS;
  const endMs = endOfDay(params.endMs) + EDGE_PADDING_DAYS * DAY_MS;
  const spanMs = Math.max(DAY_MS, endMs - startMs);
  const width = Math.max(320, Math.round(params.chartWidth * zoom));
  const pxPerMs = width / spanMs;

  const stepDays =
    TICK_STEPS_DAYS.find((days) => days * DAY_MS * pxPerMs >= MIN_TICK_GAP_PX) ??
    TICK_STEPS_DAYS[TICK_STEPS_DAYS.length - 1]!;

  const stepMs = stepDays * DAY_MS;
  const ticks: GanttTick[] = [];
  for (let cursor = startMs; cursor <= endMs; cursor += stepMs) {
    ticks.push({ ms: cursor, label: formatTick(cursor, stepDays) });
  }

  return {
    startMs,
    endMs,
    width,
    pxPerMs,
    ticks,
    x(ms: number) {
      return Math.round((ms - startMs) * pxPerMs);
    },
  };
}
