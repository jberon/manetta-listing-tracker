import test from "node:test";
import assert from "node:assert/strict";
import { stateAbbreviationFromFips, stateAbbreviationFromOsm } from "./geospatial";

test("Census state FIPS values map to provider state abbreviations", () => {
  assert.equal(stateAbbreviationFromFips("34"), "NJ");
  assert.equal(stateAbbreviationFromFips("36"), "NY");
  assert.equal(stateAbbreviationFromFips("6"), "CA");
  assert.equal(stateAbbreviationFromFips("99"), undefined);
});

test("OpenStreetMap fallback accepts only explicit state codes", () => {
  assert.equal(stateAbbreviationFromOsm("NJ"), "NJ");
  assert.equal(stateAbbreviationFromOsm("US-NY"), "NY");
  assert.equal(stateAbbreviationFromOsm("New Jersey"), undefined);
  assert.equal(stateAbbreviationFromOsm(undefined), undefined);
});