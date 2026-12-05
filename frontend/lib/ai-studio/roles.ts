export const STAFF_ROLES = ["owner", "administrator", "content_editor"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return value === "owner" || value === "administrator" || value === "content_editor";
}

export function canManageAiSettings(role: StaffRole) {
  return role === "owner";
}

export function canGenerate(role: StaffRole) {
  return role === "owner" || role === "administrator" || role === "content_editor";
}

export function canSaveGeneratedProduct(role: StaffRole) {
  return role === "owner" || role === "administrator";
}

export function staffScopeAllowed(input: { role: StaffRole; staffStoreId: string | null; storeId: string | null }) {
  if (input.role === "owner") return input.staffStoreId === null || input.staffStoreId === input.storeId;
  if (!input.staffStoreId || !input.storeId) return false;
  return input.staffStoreId === input.storeId;
}
