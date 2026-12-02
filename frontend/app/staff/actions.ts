"use server";

import { headers } from "next/headers";
import { consumePasswordReset } from "@/lib/db/ai-studio";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function resetStaffPasswordAction(_state: { error?: string; ok?: boolean } | null, formData: FormData) {
  const ip = clientIp((await headers()).get("x-forwarded-for"));
  if (!rateLimit(`staff-reset:${ip}`, 8, 15 * 60 * 1000)) return { error: "Too many attempts. Wait a few minutes." };
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters" };
  if (password !== confirm) return { error: "Passwords do not match" };
  const ok = await consumePasswordReset(token, password);
  if (!ok) return { error: "This link is invalid or has expired" };
  return { ok: true };
}
