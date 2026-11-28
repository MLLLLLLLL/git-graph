import { describe, expect, it } from "vitest";
import { buildTimeScale } from "./timeScale";

const DAY = 86_400_000;

function localDay(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day).getTime();
}

describe("buildTimeScale", () => {
  it("起点映射到 0，终点映射到右边界", () => {
    const scale = buildTimeScale({
      startMs: localDay(2026, 11, 1),
      endMs: localDay(2026, 11, 20),
      chartWidth: 800,
    });

    expect(scale.x(scale.startMs)).toBe(0);
    expect(Math.abs(scale.x(scale.endMs) - scale.width)).toBeLessThanOrEqual(1);
  });

  it("两端各留两天余量", () => {
    const scale = buildTimeScale({
      startMs: localDay(2026, 11, 10),
      endMs: localDay(2026, 11, 10),
      chartWidth: 600,
    });

    expect(scale.startMs).toBe(localDay(2026, 11, 8));
    expect(scale.endMs).toBeGreaterThan(localDay(2026, 11, 12));
    expect(scale.endMs).toBeLessThan(localDay(2026, 11, 13));
  });

  it("相邻刻度间距不小于 72 像素", () => {
    const scale = buildTimeScale({
      startMs: localDay(2026, 1, 1),
      endMs: localDay(2026, 12, 31),
      chartWidth: 900,
    });

    expect(scale.ticks.length).toBeGreaterThan(1);
    for (let index = 1; index < scale.ticks.length; index += 1) {
      const gap = scale.x(scale.ticks[index]!.ms) - scale.x(scale.ticks[index - 1]!.ms);
      expect(gap).toBeGreaterThanOrEqual(72);
    }
  });

  it("放大后宽度成倍增加", () => {
    const base = {
      startMs: localDay(2026, 11, 1),
      endMs: localDay(2026, 11, 20),
      chartWidth: 800,
    };
    const normal = buildTimeScale(base);
    const zoomed = buildTimeScale({ ...base, zoom: 2 });

    expect(zoomed.width).toBe(normal.width * 2);
    expect(zoomed.pxPerMs).toBeGreaterThan(normal.pxPerMs);
  });

  it("起止相同时不会除零", () => {
    const scale = buildTimeScale({
      startMs: localDay(2026, 11, 10),
      endMs: localDay(2026, 11, 10),
      chartWidth: 320,
    });

    expect(Number.isFinite(scale.pxPerMs)).toBe(true);
    expect(Number.isFinite(scale.x(scale.startMs))).toBe(true);
  });
});
