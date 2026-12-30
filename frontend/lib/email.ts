import {
  bookingNotificationEmail,
  bookingStatusEmail,
  bookingSubmittedEmail,
  enquiryEmail,
  orderReceiptEmail,
  orderStatusEmail,
  placedOrderNotificationEmail,
  staffAccessEmail,
  welcomeEmail,
} from "@/lib/email-templates";
import type { OrderReceipt } from "@/lib/types";

export async function sendMail(input: { to: string; subject: string; text: string; html: string; from?: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = input.from || process.env.EMAIL_FROM;
  if (!key || !from) {
    console.warn("Email skipped: RESEND_API_KEY or EMAIL_FROM is not set");
    return false;
  }
  try {
    const { Resend } = await import("resend");
    const result = await new Resend(key).emails.send({
      from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    if (result.error) {
      console.error("Email failed", result.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Email failed", error);
    return false;
  }
}

export async function sendVerificationCode(input: { to: string; code: string }) {
  const from = process.env.VERIFICATION_EMAIL_FROM || process.env.EMAIL_FROM;
  const text = `Your NXTgen Studio verification code is ${input.code}. It expires in 10 minutes. If you did not create an account, you can ignore this email.`;
  const html = `<p>Your NXTgen Studio verification code is <strong>${input.code}</strong>.</p><p>It expires in 10 minutes.</p><p>If you did not create an account, you can ignore this email.</p>`;
  return sendMail({ to: input.to, from, subject: "Your NXTgen Studio verification code", text, html });
}

export async function sendPasswordResetEmail(input: { to: string; fullName: string; link: string }) {
  const from = process.env.VERIFICATION_EMAIL_FROM || process.env.EMAIL_FROM;
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const text = [
    `Hi ${first},`,
    "",
    "Reset your NXTgen Studio password with this link:",
    input.link,
    "",
    "This link expires in one hour. If you did not ask to reset your password, you can ignore this email.",
  ].join("\n");
  const html = [
    `<p>Hi ${first.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")},</p>`,
    `<p>Reset your NXTgen Studio password with this link:</p>`,
    `<p><a href="${input.link.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">Reset password</a></p>`,
    `<p>This link expires in one hour. If you did not ask to reset your password, you can ignore this email.</p>`,
  ].join("");
  return sendMail({ to: input.to, from, subject: "Reset your NXTgen Studio password", text, html });
}

export async function sendWelcomeEmail(input: { to: string; fullName: string }) {
  const message = welcomeEmail(input);
  await sendMail({ to: input.to, ...message });
}

export async function sendOrderReceipt(receipt: OrderReceipt) {
  const message = orderReceiptEmail(receipt);
  await sendMail({ to: receipt.email, ...message });
}

export async function sendOrderStatusEmail(input: {
  to: string;
  fullName: string;
  orderNumber: string;
  status: string;
  fulfillment?: string;
  totalCents?: number;
  currency?: string;
}) {
  const message = orderStatusEmail(input);
  await sendMail({ to: input.to, ...message });
}

export async function sendEnquiryEmail(input: { productName: string; productUrl: string; storeName: string; message: string }) {
  const message = enquiryEmail(input);
  await sendMail({ to: "customsnairobi@gmail.com", ...message });
}

export async function sendPlacedOrderNotification(input: {
  to: string;
  storeName: string;
  pickupAddress: string;
  receipt: OrderReceipt;
}) {
  if (!input.to) return;
  const message = placedOrderNotificationEmail(input);
  await sendMail({ to: input.to, ...message });
}

export async function sendStaffAccessEmail(input: { to: string; fullName: string; link: string }) {
  const message = staffAccessEmail(input);
  await sendMail({ to: input.to, ...message });
}

export async function sendBookingSubmittedEmail(input: {
  to: string;
  bookingNumber: string;
  storeName: string;
  fullName: string;
  serviceName: string;
  preferredDate: string;
  preferredTime: string;
  intakeAnswers: { label: string; value: string }[];
  specialRequests?: string;
}) {
  if (!input.to.trim()) return false;
  const message = bookingSubmittedEmail(input);
  return sendMail({ to: input.to.trim(), ...message });
}

export async function sendBookingNotificationEmail(input: {
  to: string;
  bookingNumber: string;
  storeName: string;
  fullName: string;
  phone: string;
  email: string;
  serviceName: string;
  preferredDate: string;
  preferredTime: string;
  intakeAnswers: { label: string; value: string }[];
  specialRequests?: string;
}) {
  if (!input.to.trim()) return false;
  const message = bookingNotificationEmail(input);
  return sendMail({ to: input.to.trim(), ...message });
}

export async function sendBookingStatusEmail(input: {
  to: string;
  fullName: string;
  orderNumber: string;
  bookingStatus: "accepted" | "rejected" | "cancelled" | "completed" | "pending";
  serviceName: string;
  preferredDate?: string;
  preferredTime?: string;
  storeName?: string;
}) {
  if (!input.to.trim()) return false;
  const message = bookingStatusEmail(input);
  return sendMail({ to: input.to.trim(), ...message });
}
