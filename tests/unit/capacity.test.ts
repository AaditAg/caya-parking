import { describe, expect, it } from "vitest";
import { fits, freeSegments, freeThroughout, peakUsage } from "@/lib/capacity";
import { formatWindow, fromDubaiInput, HOUR, presetInstant, toDubaiInput } from "@/lib/time";

const s = (startAt: number, endAt: number, spaces: number) => ({ startAt, endAt, spaces });

describe("capacity rules", () => {
  it("uses the busiest moment, not the sum of overlapping records", () => {
    expect(peakUsage([s(0, 5, 1), s(5, 10, 1)], s(0, 10, 0))).toBe(1);
    expect(fits([s(0, 5, 1), s(5, 10, 1)], s(0, 10, 1))).toBe(true);
    expect(fits([s(0, 6, 1), s(5, 10, 1)], s(0, 10, 1))).toBe(false);
  });
  it("lets back-to-back windows share the same spaces", () => {
    expect(fits([s(0, 7, 2)], s(7, 9, 2))).toBe(true);
    expect(fits([s(0, 7, 2)], s(6, 9, 1))).toBe(false);
  });
  it("splits an offer into the parts that are still free", () => {
    expect(freeSegments(s(0, 10, 2), [s(2, 4, 1), s(4, 6, 2)])).toEqual([s(0, 2, 2), s(2, 4, 1), s(6, 10, 2)]);
    expect(freeSegments(s(0, 10, 2), [s(0, 10, 2)])).toEqual([]);
    expect(freeSegments(s(0, 10, 1), [], 4)).toEqual([s(4, 10, 1)]);
  });
  it("needs spaces to be free for the whole window", () => {
    const free = [s(0, 2, 2), s(2, 4, 1), s(6, 10, 2)];
    expect(freeThroughout(free, { startAt: 0, endAt: 4 })).toBe(1);
    expect(freeThroughout(free, { startAt: 3, endAt: 7 })).toBe(0);
    expect(freeThroughout(free, { startAt: 9, endAt: 11 })).toBe(0);
  });
});

describe("Dubai time", () => {
  it("converts wall-clock time to UTC and back, whatever the device timezone", () => {
    expect(new Date(fromDubaiInput("2026-01-02T01:30")).toISOString()).toBe("2026-01-01T21:30:00.000Z");
    expect(toDubaiInput(fromDubaiInput("2026-01-02T01:30"))).toBe("2026-01-02T01:30");
  });
  it("describes windows that cross midnight", () => {
    const start = fromDubaiInput("2026-01-02T19:00");
    expect(formatWindow(start, start + 6 * HOUR, start)).toBe("Today, 7pm to 1am");
  });
  it("finds tonight and the coming weekend", () => {
    const friday = fromDubaiInput("2026-01-02T12:00");
    expect(toDubaiInput(presetInstant("tonight", friday))).toBe("2026-01-02T19:00");
    expect(toDubaiInput(presetInstant("weekend", friday))).toBe("2026-01-03T19:00");
    expect(toDubaiInput(presetInstant("tonight", friday + 9 * HOUR))).toBe("2026-01-02T21:00");
  });
});
