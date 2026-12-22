import { test } from "node:test";
import assert from "node:assert/strict";
import { isShorts, lastSlot, LATE_MS, planLane, platformIssue, slotsAfter } from "./publish-plan.ts";

// Москва: UTC+3. 12:00 в Москве = 09:00 UTC.
const at = (s: string) => Date.parse(`2026-12-${s}:00Z`);
const iso = (n: number) => new Date(n).toISOString().slice(8, 16);
const T = ["12:00"], TZ = 180;
const item = (id: string, slotAt: number | null = null, pinned = false) => ({ id, slotAt, pinned });
const plan = (list: ReturnType<typeof item>[], now: number, auto = true, times = T) => {
  const m = planLane(list, times, TZ, now, auto);
  return list.map((x) => `${x.id} ${iso(m.get(x.id)!.slotAt)}${m.get(x.id)!.pinned ? " p" : ""}`);
};

test("времена полосы: по местному времени, по порядку, без прошедших", () => {
  assert.deepEqual(slotsAfter(["20:00", "12:00"], TZ, at("22T10:00"), 3).map(iso), ["22T17:00", "23T09:00", "23T17:00"]);
  assert.deepEqual(slotsAfter(["01:00"], TZ, at("22T21:30"), 2).map(iso), ["22T22:00", "23T22:00"]);
  assert.deepEqual(slotsAfter(["12:00"], TZ, at("22T09:00"), 1).map(iso), ["23T09:00"], "минута выхода уже наступила");
  assert.deepEqual(slotsAfter([], TZ, at("22T09:00"), 2), []);
  assert.equal(iso(lastSlot(["12:00", "20:00"], TZ, at("22T10:00"))!), "22T09:00");
  assert.equal(iso(lastSlot(["12:00", "20:00"], TZ, at("22T08:00"))!), "21T17:00");
});

test("ролики полосы встают друг за другом, новый не выходит сразу", () => {
  assert.deepEqual(plan([item("a"), item("b"), item("c")], at("22T10:00")), ["a 23T09:00", "b 24T09:00", "c 25T09:00"]);
});

test("первый ждал это время: держит его два часа, остальные стоят дальше", () => {
  const list = [item("a", at("22T09:00")), item("b", at("23T09:00"))];
  assert.deepEqual(plan(list, at("22T09:20")), ["a 22T09:00", "b 23T09:00"]);
  assert.deepEqual(plan(list, at("22T09:00") + LATE_MS + 1), ["a 23T09:00", "b 24T09:00"], "опоздал: время пропущено, порядок тот же");
  assert.deepEqual(plan(list, at("22T09:20"), false), ["a 23T09:00", "b 24T09:00"], "расписание выключено: всё впереди");
});

test("неготовый первый переходит на следующее время, второй его не обгоняет", () => {
  const list = [item("a", at("22T09:00")), item("b", at("22T10:00"))];
  assert.deepEqual(plan(list, at("22T10:05"), true, ["12:00", "13:00"]), ["a 22T10:00", "b 23T09:00"]);
});

test("своё время ролика стоит отдельно; прошло давно — ролик снова в общем порядке", () => {
  const list = [item("a", at("25T15:00"), true), item("b")];
  assert.deepEqual(plan(list, at("22T10:00")), ["a 25T15:00 p", "b 23T09:00"]);
  assert.deepEqual(plan([item("a", at("22T08:00"), true), item("b")], at("22T08:30")), ["a 22T08:00 p", "b 22T09:00"]);
  assert.deepEqual(plan([item("a", at("20T08:00"), true), item("b")], at("22T08:30")), ["a 22T09:00", "b 23T09:00"]);
});

test("Shorts: вертикальный или квадратный до 3 минут", () => {
  assert.equal(isShorts(180, "9:16"), true);
  assert.equal(isShorts(60, "1:1"), true);
  assert.equal(isShorts(181, "9:16"), false);
  assert.equal(isShorts(60, "16:9"), false);
  assert.equal(isShorts(60, null), true);
});

test("что не примет площадка", () => {
  const mb = 1024 * 1024;
  assert.match(platformIssue("telegram", { sec: 60, bytes: 51 * mb, format: "9:16" })!, /50 МБ/);
  assert.equal(platformIssue("telegram", { sec: 60, bytes: 49 * mb, format: "9:16" }), null);
  assert.match(platformIssue("instagram", { sec: 60, bytes: 301 * mb, format: "9:16" })!, /300 МБ/);
  assert.equal(platformIssue("youtube", { sec: 600, bytes: 900 * mb, format: "16:9" }), null);
});
