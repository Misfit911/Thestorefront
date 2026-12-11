export type LimitNumbers = {
  maxColours: number;
  maxPhotosPerColour: number;
  maxPhotosPerProduct: number;
  maxImageBytes: number;
  maxConcurrentUploads: number;
  maxMonthlyUploadBytes: number;
  maxStorageBytes: number;
  maxGenerationsPerHour: number;
  maxRegenerationsPerHour: number;
};

export const PLAN_LIMIT_PRESETS: Record<"link" | "growth" | "custom", LimitNumbers> = {
  link: {
    maxColours: 3,
    maxPhotosPerColour: 4,
    maxPhotosPerProduct: 12,
    maxImageBytes: 3_145_728,
    maxConcurrentUploads: 2,
    maxMonthlyUploadBytes: 536_870_912,
    maxStorageBytes: 2_147_483_648,
    maxGenerationsPerHour: 8,
    maxRegenerationsPerHour: 1,
  },
  growth: {
    maxColours: 5,
    maxPhotosPerColour: 7,
    maxPhotosPerProduct: 35,
    maxImageBytes: 3_145_728,
    maxConcurrentUploads: 5,
    maxMonthlyUploadBytes: 2_147_483_648,
    maxStorageBytes: 10_737_418_240,
    maxGenerationsPerHour: 20,
    maxRegenerationsPerHour: 3,
  },
  custom: {
    maxColours: 5,
    maxPhotosPerColour: 7,
    maxPhotosPerProduct: 35,
    maxImageBytes: 3_145_728,
    maxConcurrentUploads: 5,
    maxMonthlyUploadBytes: 8_589_934_592,
    maxStorageBytes: 42_949_672_960,
    maxGenerationsPerHour: 60,
    maxRegenerationsPerHour: 10,
  },
};

export function planLimitId(plan: string) {
  if (plan === "growth" || plan === "custom") return `plan:${plan}`;
  return "plan:link";
}

export function planFromLimitId(id: string) {
  if (id === "plan:growth" || id === "plan:custom" || id === "plan:link") return id.slice(5) as "link" | "growth" | "custom";
  return null;
}
