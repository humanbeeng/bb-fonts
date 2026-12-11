import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTypeface } from "./fonts.ts";
import { pickerRows, type Row } from "./picker-rows.ts";

const options = ["Helvetica Neue", "Inter", "Menlo"];
const first = (query: string, matches: string[], hasLocalList: boolean): Row =>
  pickerRows({ query, options, matches, hasLocalList })[0]!;

test("without this computer's list, Enter on an unlisted name saves what was typed", () => {
  assert.deepEqual(first("Helvetica", ["Helvetica Neue"], false), { kind: "typed", text: "Helvetica" });
});

test("with this computer's list, Enter on a partial name picks the top match", () => {
  const rows = pickerRows({ query: "helv", options, matches: ["Helvetica Neue"], hasLocalList: true });
  assert.deepEqual(rows, [
    { kind: "font", name: "Helvetica Neue" },
    { kind: "typed", text: "helv" },
  ]);
});

test("a listed name typed in any case picks that name, with or without the list", () => {
  for (const hasLocalList of [true, false]) {
    const rows = pickerRows({ query: "inter", options, matches: ["Inter", "Helvetica Neue"], hasLocalList });
    assert.deepEqual(rows, [
      { kind: "font", name: "Inter" },
      { kind: "font", name: "Helvetica Neue" },
    ]);
  }
});

test("a quoted listed name still counts as listed", () => {
  assert.deepEqual(first('"Menlo"', ["Menlo"], true), { kind: "font", name: "Menlo" });
});

test("a pasted stack is offered first, even when its first name is listed", () => {
  assert.deepEqual(first("Inter, system-ui", ["Inter"], true), { kind: "typed", text: "Inter, system-ui" });
});

test("an empty search lists bb default and then every option", () => {
  assert.deepEqual(pickerRows({ query: " ", options, matches: [], hasLocalList: true }), [
    { kind: "default" },
    ...options.map((name) => ({ kind: "font", name })),
  ]);
});

test("a pasted stack becomes the typeface and its fallbacks, without quotes", () => {
  assert.deepEqual(parseTypeface(`'SF Mono', "Fira Code", monospace`), {
    family: "SF Mono",
    fallbacks: ["Fira Code", "monospace"],
  });
});

test("a single name leaves the fallbacks alone, and blank input clears the typeface", () => {
  assert.deepEqual(parseTypeface(' "Inter" '), { family: "Inter" });
  assert.deepEqual(parseTypeface(" , "), { family: undefined });
});

test("a generic family is taken as typed, not as an installed font containing it", () => {
  const rows = pickerRows({ query: "serif", options: ["PT Serif", "Inter"], matches: ["PT Serif"], hasLocalList: true });
  assert.deepEqual(rows[0], { kind: "typed", text: "serif" });
});
