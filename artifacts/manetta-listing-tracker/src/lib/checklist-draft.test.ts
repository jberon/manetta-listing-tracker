import test from "node:test";
import assert from "node:assert/strict";
import { updateChecklistDraft } from "./checklist-draft";

test("a dirty checklist draft keeps its original version across polling", () => {
  const draft = updateChecklistDraft(
    undefined,
    { status: "open", note: "", version: 1 },
    { note: "Local research" },
    { dirtyNote: true },
  );
  const afterPolling = updateChecklistDraft(
    draft,
    { status: "verified", note: "Saved in another tab", version: 2 },
    { status: "blocked" },
    { dirtyStatus: true },
  );
  assert.equal(afterPolling.baseVersion, 1);
  assert.equal(afterPolling.note, "Local research");
  assert.equal(afterPolling.status, "blocked");
});