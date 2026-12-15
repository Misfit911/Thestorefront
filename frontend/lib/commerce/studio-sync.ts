export type ReviewSaveState = { dirty: boolean; saving: boolean; error: string | null };

export type ItemActionState = { kind: "running" | "success" | "error"; action: string; message?: string };

export type ExitRiskInput = {
  reviewDirty: boolean;
  reviewSaving: boolean;
  actionsRunning: boolean;
  publishQueued: boolean;
  bulkRunning: boolean;
  lockPending: boolean;
  generatingUnfinished: boolean;
  shopUnsaved: boolean;
};

export function studioExitRisk(input: ExitRiskInput) {
  return input.reviewDirty
    || input.reviewSaving
    || input.actionsRunning
    || input.publishQueued
    || input.bulkRunning
    || input.lockPending
    || input.generatingUnfinished
    || input.shopUnsaved;
}

export function navigationConfirms(source: "user-tab" | "user-leave" | "program", risk: boolean) {
  if (source === "program" || source === "user-tab") return false;
  return risk;
}

export function shouldApplyEdit(responseEpoch: number, currentEpoch: number) {
  return responseEpoch === currentEpoch;
}

export function isTerminalUploadSessionError(message: string) {
  return /expired|not found|already in the catalogue/i.test(message);
}

const SHOP_SAVE_ACTIONS = new Set(["save-draft", "keep"]);

export function reconcileItemActions(
  items: { sessionId: string; saved?: boolean }[],
  actions: Record<string, ItemActionState>,
) {
  const next: Record<string, ItemActionState> = { ...actions };
  for (const item of items) {
    const state = next[item.sessionId];
    if (!state || state.kind === "running" || !SHOP_SAVE_ACTIONS.has(state.action)) continue;
    if (item.saved && state.kind === "error") {
      next[item.sessionId] = { kind: "success", action: state.action, message: "Saved." };
    } else if (!item.saved && state.kind === "success") {
      next[item.sessionId] = { kind: "error", action: state.action, message: "Not saved. Try again." };
    }
  }
  return next;
}
