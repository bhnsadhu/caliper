import { expect, test } from "vitest";
import { defaultUnits, readGirth, readHeight, readWeight, showGirth, showHeight, showWeight } from "./units";

test.each([
  ["178", "metric", 178], ["1.78", "metric", 178], ["1,78", "metric", 178], ["178 cm", "imperial", 178], ["1.78 m", "imperial", 178],
  ["5'10", "imperial", 177.8], ["5 ft 10 in", "imperial", 177.8], ["5’10”", "metric", 177.8], ["5 10", "imperial", 177.8], ["70in", "imperial", 177.8],
  ["70", "imperial", 177.8], ["6", "imperial", 182.88], ["6 ft", "metric", 182.88], ["5 ft 7.5 in", "imperial", 171.45],
] as const)("height %s (%s)", (text, units, cm) => expect(readHeight(text, units)).toBeCloseTo(cm, 1)); // prettier-ignore

test.each([
  ["74", "metric", 74], ["74.5 kg", "imperial", 74.5], ["163", "imperial", 73.9], ["163 lb", "metric", 73.9], ["11 st 6", "metric", 72.6],
] as const)("weight %s (%s)", (text, units, kg) => expect(readWeight(text, units)).toBeCloseTo(kg, 1)); // prettier-ignore

test("girths", () => {
  expect(readGirth("34.5", "imperial")).toBeCloseTo(87.6, 1);
  expect(readGirth("88 cm", "imperial")).toBe(88);
  expect(readGirth("", "metric")).toBeNull();
});
test("nonsense is not a number", () => {
  expect(readHeight("tall", "metric")).toBeNull();
  expect(readWeight("-", "imperial")).toBeNull();
});
test("what is shown reads back as the same value", () => {
  for (let cm = 140; cm <= 205; cm += 0.5) expect(readHeight(showHeight(cm, "metric"), "metric")).toBeCloseTo(cm, 5);
  for (let inch = 56; inch <= 80; inch += 0.5) expect(readHeight(showHeight(inch * 2.54, "imperial"), "imperial")).toBeCloseTo(inch * 2.54, 5);
  for (let lb = 90; lb <= 350; lb += 7) expect(readWeight(showWeight(lb * 0.45359237, "imperial"), "imperial")).toBeCloseTo(lb * 0.45359237, 5);
  expect(readGirth(showGirth(86.4, "metric"), "metric")).toBeCloseTo(86.4, 5);
  expect(showHeight(182.88, "imperial")).toBe("6\u00a0ft\u00a00\u00a0in");
});
test("units follow the browser's region", () => {
  expect(defaultUnits("en-US")).toBe("imperial");
  expect(defaultUnits("en-GB")).toBe("metric");
  expect(defaultUnits("es")).toBe("metric");
});
