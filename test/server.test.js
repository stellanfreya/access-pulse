const test = require("node:test");
const assert = require("node:assert/strict");
const { isActive, validateReport, REPORT_LIFETIME_MS } = require("../server");

test("reports are active until their expiration timestamp", () => {
  const now = Date.now();
  assert.equal(isActive({ expiresAt: new Date(now + 1).toISOString() }, now), true);
  assert.equal(isActive({ expiresAt: new Date(now).toISOString() }, now), false);
});

test("the report lifetime is two hours", () => {
  assert.equal(REPORT_LIFETIME_MS, 2 * 60 * 60 * 1000);
});

test("report validation accepts supported reports and rejects invalid fields", () => {
  const valid = { type: "Blocked ramp", location: "Central Station", details: "North entrance" };
  assert.equal(validateReport(valid), null);
  assert.match(validateReport(null), /Provide a report/);
  assert.match(validateReport([]), /Provide a report/);
  assert.match(validateReport({ ...valid, type: "Unlisted issue" }), /Choose a listed/);
  assert.match(validateReport({ ...valid, location: " " }), /Location must/);
  assert.match(validateReport({ ...valid, details: "x".repeat(501) }), /500 characters/);
});
