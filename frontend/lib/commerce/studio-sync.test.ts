import assert from "node:assert/strict";
import test from "node:test";
import { decideIdempotencyReplay } from "./idempotency-decision";
import { isTerminalUploadSessionError, navigationConfirms, reconcileItemActions, shouldApplyEdit, studioExitRisk, type ExitRiskInput } from "./studio-sync";

const clear: ExitRiskInput = {
  reviewDirty: false,
  reviewSaving: false,
  actionsRunning: false,
  publishQueued: false,
  bulkRunning: false,
  lockPending: false,
  generatingUnfinished: false,
  shopUnsaved: false,
};

test("idempotency replays a completed response and does not rerun processing or failed keys", () => {
  assert.deepEqual(decideIdempotencyReplay(null, "abc"), { action: "run" });
  assert.deepEqual(
    decideIdempotencyReplay({ status: "completed", fingerprint: "abc", response: { ok: true, productId: "p1" } }, "abc"),
    { action: "replay", body: { ok: true, productId: "p1" } },
  );
  assert.equal(decideIdempotencyReplay({ status: "completed", fingerprint: "abc", response: null }, "abc").action, "processing");
  assert.equal(decideIdempotencyReplay({ status: "processing", fingerprint: "abc", response: null }, "abc").action, "processing");
  assert.deepEqual(
    decideIdempotencyReplay({ status: "failed", fingerprint: "abc", response: { error: "The draft could not be saved" } }, "abc"),
    { action: "failed", body: { error: "The draft could not be saved" } },
  );
  assert.equal(decideIdempotencyReplay({ status: "completed", fingerprint: "abc", response: { ok: true } }, "other").action, "mismatch");
});

test("exit risk covers dirty edits, in-flight work, unfinished generation, and shop-unsaved products", () => {
  assert.equal(studioExitRisk(clear), false);
  assert.equal(studioExitRisk({ ...clear, reviewDirty: true }), true);
  assert.equal(studioExitRisk({ ...clear, reviewSaving: true }), true);
  assert.equal(studioExitRisk({ ...clear, bulkRunning: true }), true);
  assert.equal(studioExitRisk({ ...clear, actionsRunning: true }), true);
  assert.equal(studioExitRisk({ ...clear, generatingUnfinished: true }), true);
  assert.equal(studioExitRisk({ ...clear, shopUnsaved: true }), true);
});

test("studio tab changes and the automatic review transition do not ask for confirmation", () => {
  assert.equal(navigationConfirms("program", true), false);
  assert.equal(navigationConfirms("user-tab", true), false);
  assert.equal(navigationConfirms("user-leave", true), true);
  assert.equal(navigationConfirms("user-leave", false), false);
});

test("a late edit response is ignored once a newer edit has started", () => {
  assert.equal(shouldApplyEdit(2, 2), true);
  assert.equal(shouldApplyEdit(1, 2), false);
});

test("expired upload sessions stay terminal and ordinary upload errors can still fall back", () => {
  assert.equal(isTerminalUploadSessionError("This upload has expired"), true);
  assert.equal(isTerminalUploadSessionError("Upload session was not found"), true);
  assert.equal(isTerminalUploadSessionError("This draft is already in the catalogue."), true);
  assert.equal(isTerminalUploadSessionError("direct"), false);
  assert.equal(isTerminalUploadSessionError("Request failed"), false);
});

test("refresh reconciles shop saves and leaves publish errors and running actions alone", () => {
  const next = reconcileItemActions(
    [
      { sessionId: "saved", saved: true },
      { sessionId: "missing", saved: false },
      { sessionId: "publishing", saved: true },
      { sessionId: "busy", saved: false },
    ],
    {
      saved: { kind: "error", action: "save-draft", message: "The draft could not be saved" },
      missing: { kind: "success", action: "keep", message: "Draft saved." },
      publishing: { kind: "error", action: "publish", message: "Instagram: not connected" },
      busy: { kind: "running", action: "save-draft" },
    },
  );
  assert.equal(next.saved?.kind, "success");
  assert.equal(next.missing?.kind, "error");
  assert.equal(next.publishing?.message, "Instagram: not connected");
  assert.equal(next.busy?.kind, "running");
});
