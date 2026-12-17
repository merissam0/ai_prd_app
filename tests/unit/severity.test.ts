import { test } from "node:test";
import assert from "node:assert/strict";
import { splitSeverity } from "../../src/lib/severity.ts";

test("a heading with a trailing (Severity: X) is split into the title and a level", () => {
  assert.deepEqual(splitSeverity("1. Large exports are an open question (Severity: High)"), {
    title: "1. Large exports are an open question",
    severity: "high",
  });
  assert.deepEqual(splitSeverity("2. Rollout (Severity: Medium)"), { title: "2. Rollout", severity: "medium" });
  assert.deepEqual(splitSeverity("3. Naming (Severity: Low)"), { title: "3. Naming", severity: "low" });
});

test("case, spacing and a stray full stop do not matter", () => {
  assert.equal(splitSeverity("1. X (severity: HIGH)").severity, "high");
  assert.equal(splitSeverity("1. X ( Severity :  medium ).").severity, "medium");
});

test("anything else stays a plain heading", () => {
  for (const t of ["Biggest gaps", "1. Plain title", "1. X (Severity: Critical)", "1. X (Severity: )", "(Severity: High) at the start", "1. X (Severity: High) and more"]) {
    assert.deepEqual(splitSeverity(t), { title: t, severity: null }, t);
  }
});

test("a severity-looking phrase inside the title text is not pulled out", () => {
  const t = "1. Handle the word (Severity: High) in alerts";
  assert.equal(splitSeverity(t).severity, null);
});
