import { formatMoney } from "@/lib/money";
import { orderStatusLabel } from "@/lib/order-status";
import type { OrderReceipt } from "@/lib/types";

function money(cents: number, currency?: string) {
  return formatMoney(cents, currency === "GBP" ? "GBP" : "KES");
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://customskenya.com").replace(/\/$/, "");
}

function wrapEmail(title: string, inner: string, footer?: string) {
  const note =
    footer ??
    `Look up an order any time at <a href="${siteUrl()}" style="color:#111111;">${siteUrl().replace(/^https?:\/\//, "")}</a> with the order number and the email used at checkout.`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f5f5f5;color:#111111;font-family:Helvetica Neue,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;background:#ffffff;">
            <tr>
              <td style="padding:28px 32px 20px;border-bottom:1px solid #e5e5e5;">
                <p style="margin:0;font-size:16px;font-weight:600;letter-spacing:0.04em;">Customs KE</p>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">${inner}</td>
            </tr>
            <tr>
              <td style="padding:0 32px 32px;color:#707072;font-size:12px;line-height:1.6;">
                ${note}<br /><br />
                Customs KE
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function heading(text: string) {
  return `<h1 style="margin:0 0 16px;font-size:28px;line-height:1.1;letter-spacing:-0.03em;">${escapeHtml(text)}</h1>`;
}

function paragraph(text: string) {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#111111;">${text}</p>`;
}

function button(href: string, label: string) {
  return `<p style="margin:24px 0 0;">
    <a href="${escapeHtml(href)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:13px;font-weight:600;">${escapeHtml(label)}</a>
  </p>`;
}

export function welcomeEmail(input: { fullName: string; to: string }) {
  const url = siteUrl();
  const subject = "Welcome to the Community of Customs KE Members";
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const html = wrapEmail(
    subject,
    [
      heading("You're now a Member"),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph("Your Membership account is ready. Sign in with this email to unlock member prices and keep your orders in one place."),
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
        <tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e5;font-size:14px;">Member prices on selected styles</td></tr>
        <tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e5;font-size:14px;">Faster checkout with your saved details</td></tr>
        <tr><td style="padding:10px 0;font-size:14px;">Order updates sent to ${escapeHtml(input.to)}</td></tr>
      </table>`,
      button(url, "Shop as a member"),
    ].join(""),
    `You're signed in as ${escapeHtml(input.to)}.`,
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    "You're now a Member. Your account is ready.",
    `Sign in with ${input.to} at ${url} to buy member prices and keep your orders in one place.`,
    "",
    "Customs KE",
  ].join("\n");
  return { subject, html, text };
}

function fulfillmentLine(
  receipt: Pick<
    OrderReceipt,
    "fulfillment" | "pickupAddress" | "pickupPointName" | "pickupPointAddress" | "deliveryProviderName" | "area" | "street" | "deliveryEstimateLabel"
  >,
) {
  if (receipt.fulfillment === "pickup") {
    return `Store pickup: ${receipt.pickupPointAddress || receipt.pickupAddress || "the store"}`;
  }
  if (receipt.fulfillment === "mtaani") {
    const label = [receipt.pickupPointName, receipt.pickupPointAddress || receipt.pickupAddress].filter(Boolean).join(" — ");
    return `Pickup Mtaani: ${label || "Selected point"}${receipt.deliveryEstimateLabel ? ` (${receipt.deliveryEstimateLabel})` : ""}`;
  }
  const provider = receipt.deliveryProviderName ? ` via ${receipt.deliveryProviderName}` : "";
  const estimate = receipt.deliveryEstimateLabel ? ` (${receipt.deliveryEstimateLabel})` : "";
  return `Delivery${provider}: ${[receipt.area, receipt.street].filter(Boolean).join(", ")}${estimate}`;
}

function paymentLine(receipt: Pick<OrderReceipt, "paymentMethod" | "mpesaReceipt">) {
  return receipt.mpesaReceipt ? `${receipt.paymentMethod} (${receipt.mpesaReceipt})` : receipt.paymentMethod;
}

function itemLines(receipt: OrderReceipt) {
  return receipt.items.map((item) => {
    const detail = [item.color, item.size].filter(Boolean).join(", ");
    const label = detail ? `${item.name} (${detail})` : item.name;
    return `${label} × ${item.quantity} — ${money(item.unitPriceCents * item.quantity, receipt.currency)}`;
  });
}

function itemRows(receipt: OrderReceipt) {
  return receipt.items
    .map((item) => {
      const detail = [item.color, item.size].filter(Boolean).join(" · ");
      return `<tr>
        <td style="padding:12px 0;border-bottom:1px solid #e5e5e5;font-size:14px;vertical-align:top;">
          ${escapeHtml(item.name)}${item.subtitle ? `<br /><span style="color:#707072;font-size:12px;">${escapeHtml(item.subtitle)}</span>` : ""}
          ${detail ? `<br /><span style="color:#707072;font-size:12px;">${escapeHtml(detail)} · Qty ${item.quantity}</span>` : `<br /><span style="color:#707072;font-size:12px;">Qty ${item.quantity}</span>`}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #e5e5e5;font-size:14px;text-align:right;white-space:nowrap;vertical-align:top;">${escapeHtml(money(item.unitPriceCents * item.quantity, receipt.currency))}</td>
      </tr>`;
    })
    .join("");
}

export function orderReceiptEmail(receipt: OrderReceipt) {
  const subject = `Order ${receipt.orderNumber} confirmed`;
  const first = receipt.fullName.trim().split(/\s+/)[0] || "there";
  const html = wrapEmail(
    subject,
    [
      heading("Thanks for your order"),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph(`We've received payment for order <strong>${escapeHtml(receipt.orderNumber)}</strong>. Here's your receipt.`),
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows(receipt)}
        <tr><td style="padding:12px 0 4px;font-size:14px;color:#707072;">Subtotal</td><td style="padding:12px 0 4px;font-size:14px;text-align:right;">${escapeHtml(money(receipt.subtotalCents, receipt.currency))}</td></tr>
        <tr><td style="padding:4px 0;font-size:14px;color:#707072;">Delivery</td><td style="padding:4px 0;font-size:14px;text-align:right;">${receipt.deliveryFeeCents === 0 ? "Free" : escapeHtml(money(receipt.deliveryFeeCents, receipt.currency))}</td></tr>
        <tr><td style="padding:12px 0 0;font-size:16px;font-weight:700;">Total${receipt.vatInclusiveLabel ? ` <span style="font-weight:400;font-size:12px;color:#707072;">(VAT inclusive)</span>` : ""}</td><td style="padding:12px 0 0;font-size:16px;font-weight:700;text-align:right;">${escapeHtml(money(receipt.totalCents, receipt.currency))}</td></tr>
      </table>`,
      paragraph(escapeHtml(fulfillmentLine(receipt))),
      paragraph(`Payment: ${escapeHtml(paymentLine(receipt))}`),
      button(siteUrl(), "View your order"),
    ].join(""),
  );
  const text = [
    `Hi ${receipt.fullName},`,
    "",
    `Thanks for your order ${receipt.orderNumber}. We've received your payment.`,
    "",
    ...itemLines(receipt),
    "",
    `Subtotal: ${money(receipt.subtotalCents, receipt.currency)}`,
    `Delivery: ${receipt.deliveryFeeCents === 0 ? "Free" : money(receipt.deliveryFeeCents, receipt.currency)}`,
    `Total: ${money(receipt.totalCents, receipt.currency)}${receipt.vatInclusiveLabel ? " (VAT inclusive)" : ""}`,
    "",
    fulfillmentLine(receipt),
    `Payment: ${paymentLine(receipt)}`,
    "",
    `Look this order up any time at ${siteUrl()} with the order number and this email.`,
    "",
    "Customs KE",
  ].join("\n");
  return { subject, html, text };
}

function statusCopy(input: {
  status: string;
  fulfillment?: string;
  totalCents?: number;
  currency?: string;
}) {
  const label = orderStatusLabel(input.status);
  if (input.status === "received") {
    return {
      title: "We've received your order",
      body: "We've received your order and will start preparing it.",
    };
  }
  if (input.status === "packing") {
    return {
      title: "We're packing your order",
      body: "Your payment is in and the team has started packing your order.",
    };
  }
  if (input.status === "ready") {
    return {
      title: "Ready for pickup",
      body: "Your order is ready. Bring your order number when you collect it.",
    };
  }
  if (input.status === "out_for_delivery") {
    return {
      title: "Out for delivery",
      body: "Your order is on the way. Keep your phone nearby in case the rider needs to reach you.",
    };
  }
  if (input.status === "completed") {
    return {
      title: input.fulfillment === "pickup" ? "Pickup complete" : "Delivered",
      body: "Your order is complete. Thanks for shopping with Customs KE.",
    };
  }
  if (input.status === "cancelled") {
    const amount = input.totalCents != null ? ` of ${money(input.totalCents, input.currency)}` : "";
    return {
      title: "Order cancelled",
      body: `This order has been cancelled. A refund${amount} will be processed and should reach you within 5 business days.`,
    };
  }
  return {
    title: `Order ${label.toLowerCase()}`,
    body: `Your order is now ${label.toLowerCase()}.`,
  };
}

export function orderStatusEmail(input: {
  fullName: string;
  orderNumber: string;
  status: string;
  fulfillment?: string;
  totalCents?: number;
  currency?: string;
}) {
  const label = orderStatusLabel(input.status);
  const copy = statusCopy(input);
  const subject =
    input.status === "cancelled"
      ? `Order ${input.orderNumber} cancelled`
      : input.status === "received"
        ? `We've received your order ${input.orderNumber}`
        : `Order ${input.orderNumber} is ${label.toLowerCase()}`;
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const extra =
    input.status === "cancelled"
      ? paragraph("If the refund has not appeared after 5 business days, reply to this email with your order number.")
      : "";
  const html = wrapEmail(
    subject,
    [
      heading(copy.title),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph(`Order <strong>${escapeHtml(input.orderNumber)}</strong>: ${escapeHtml(copy.body)}`),
      extra,
      button(siteUrl(), "Look up this order"),
    ].join(""),
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    `Order ${input.orderNumber}: ${copy.body}`,
    input.status === "cancelled"
      ? "If the refund has not appeared after 5 business days, reply to this email with your order number."
      : "",
    "",
    `Look it up at ${siteUrl()} with this order number and your email.`,
    "",
    "Customs KE",
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
  return { subject, html, text };
}

export function placedOrderNotificationEmail(input: {
  storeName: string;
  pickupAddress: string;
  receipt: OrderReceipt;
}) {
  const receipt = input.receipt;
  const destination =
    receipt.fulfillment === "pickup"
      ? `Store pickup: ${receipt.pickupPointAddress || input.pickupAddress}`
      : receipt.fulfillment === "mtaani"
        ? `Pickup Mtaani: ${[receipt.pickupPointName, receipt.pickupPointAddress || input.pickupAddress].filter(Boolean).join(" — ")}`
        : `Delivery${receipt.deliveryProviderName ? ` (${receipt.deliveryProviderName})` : ""}: ${[receipt.area, receipt.street].filter(Boolean).join(", ") || "Address not provided"}\nPickup address: ${input.pickupAddress}`;
  const items = itemLines(receipt);
  const subject = `New order ${receipt.orderNumber} · ${input.storeName}`;
  const text = [
    `New order for ${input.storeName}`,
    "",
    `Order ${receipt.orderNumber}`,
    receipt.fullName,
    receipt.email,
    receipt.phone,
    destination,
    receipt.note ? `Note: ${receipt.note}` : "",
    "",
    ...items,
    "",
    `Total: ${money(receipt.totalCents, receipt.currency)}${receipt.vatInclusiveLabel ? " (VAT inclusive)" : ""}`,
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
  const html = wrapEmail(
    subject,
    [
      heading(`New order · ${input.storeName}`),
      paragraph(`Order <strong>${escapeHtml(receipt.orderNumber)}</strong>`),
      paragraph(
        `${escapeHtml(receipt.fullName)}<br />${escapeHtml(receipt.email)}<br />${escapeHtml(receipt.phone)}<br />${escapeHtml(destination).replaceAll("\n", "<br />")}`,
      ),
      receipt.note ? paragraph(`Note: ${escapeHtml(receipt.note)}`) : "",
      `<ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:1.6;">${items.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
      paragraph(`<strong>Total ${money(receipt.totalCents, receipt.currency)}</strong>`),
    ].join(""),
    escapeHtml(input.storeName),
  );
  return { subject, html, text };
}

export function enquiryEmail(input: { productName: string; productUrl: string; storeName: string; message: string }) {
  const subject = `Enquiry · ${input.productName}`;
  const text = [`Shop: ${input.storeName}`, `Product: ${input.productName}`, input.productUrl, "", input.message].join("\n");
  const html = wrapEmail(
    subject,
    [
      heading("Product enquiry"),
      paragraph(`<strong>${escapeHtml(input.productName)}</strong><br />${escapeHtml(input.storeName)}`),
      paragraph(`<a href="${escapeHtml(input.productUrl)}">${escapeHtml(input.productUrl)}</a>`),
      paragraph(escapeHtml(input.message).replaceAll("\n", "<br />")),
    ].join(""),
  );
  return { subject, html, text };
}

export function staffAccessEmail(input: { fullName: string; link: string }) {
  const subject = "Set your studio password";
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const text = [
    `Hi ${first},`,
    "",
    "An owner created a studio account for this email. Set a password to sign in.",
    "A Google account does not create access on its own.",
    "",
    input.link,
    "",
    "This link expires in one hour.",
  ].join("\n");
  const html = wrapEmail(
    subject,
    [
      heading("Set your studio password"),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph("An owner created a studio account for this email. Set a password to sign in. A Google account does not create access on its own."),
      button(input.link, "Set password"),
      paragraph("This link expires in one hour."),
    ].join(""),
  );
  return { subject, html, text };
}

function bookingDetailsLines(input: {
  serviceName: string;
  preferredDate?: string;
  preferredTime?: string;
  intakeAnswers?: { label: string; value: string }[];
  specialRequests?: string;
}) {
  const lines: string[] = [`Service: ${input.serviceName}`];
  if (input.preferredDate || input.preferredTime) {
    lines.push(`Preferred time: ${[input.preferredDate, input.preferredTime].filter(Boolean).join(" at ")}`);
  }
  for (const answer of input.intakeAnswers ?? []) {
    if (answer.label && answer.value) lines.push(`${answer.label}: ${answer.value}`);
  }
  if (input.specialRequests?.trim()) lines.push(`Special requests: ${input.specialRequests.trim()}`);
  return lines;
}

export function bookingSubmittedEmail(input: {
  bookingNumber: string;
  storeName: string;
  fullName: string;
  serviceName: string;
  preferredDate: string;
  preferredTime: string;
  intakeAnswers: { label: string; value: string }[];
  specialRequests?: string;
}) {
  const subject = `Booking request ${input.bookingNumber} received`;
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const details = bookingDetailsLines(input);
  const html = wrapEmail(
    subject,
    [
      heading("Booking request received"),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph(
        `Your booking request <strong>${escapeHtml(input.bookingNumber)}</strong> for ${escapeHtml(input.storeName)} is pending confirmation. You will receive an email once the shop reviews your request.`,
      ),
      `<ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:1.6;">${details.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
      paragraph("No payment has been taken for this booking request."),
      button(siteUrl(), "View booking status"),
    ].join(""),
    `Booking reference ${escapeHtml(input.bookingNumber)} · ${escapeHtml(input.storeName)}`,
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    `Your booking request ${input.bookingNumber} for ${input.storeName} is pending confirmation.`,
    "",
    ...details,
    "",
    "No payment has been taken for this booking request.",
    "",
    input.storeName,
  ].join("\n");
  return { subject, html, text };
}

export function bookingNotificationEmail(input: {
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
  const subject = `New booking ${input.bookingNumber} · ${input.serviceName}`;
  const details = bookingDetailsLines(input);
  const html = wrapEmail(
    subject,
    [
      heading(`New service booking · ${input.storeName}`),
      paragraph(`Booking <strong>${escapeHtml(input.bookingNumber)}</strong> (Pending)`),
      paragraph(`${escapeHtml(input.fullName)}<br />${escapeHtml(input.phone)}<br />${escapeHtml(input.email)}`),
      `<ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:1.6;">${details.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
    ].join(""),
    escapeHtml(input.storeName),
  );
  const text = [
    `New service booking for ${input.storeName}`,
    `Booking ${input.bookingNumber} (Pending)`,
    input.fullName,
    input.phone,
    input.email,
    "",
    ...details,
  ].join("\n");
  return { subject, html, text };
}

export function bookingStatusEmail(input: {
  fullName: string;
  orderNumber: string;
  bookingStatus: "accepted" | "rejected" | "cancelled" | "completed" | "pending";
  serviceName: string;
  preferredDate?: string;
  preferredTime?: string;
  storeName?: string;
}) {
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const copy =
    input.bookingStatus === "accepted"
      ? {
          subject: `Booking ${input.orderNumber} accepted`,
          title: "Your booking is accepted",
          body: `Your booking request for ${input.serviceName} has been accepted.`,
        }
      : input.bookingStatus === "rejected"
        ? {
            subject: `Booking ${input.orderNumber} could not be accepted`,
            title: "Booking update",
            body: `Unfortunately ${input.storeName || "the shop"} could not accept your booking request for ${input.serviceName}.`,
          }
        : input.bookingStatus === "cancelled"
          ? {
              subject: `Booking ${input.orderNumber} cancelled`,
              title: "Booking cancelled",
              body: `Your booking for ${input.serviceName} has been cancelled.`,
            }
          : input.bookingStatus === "completed"
            ? {
                subject: `Booking ${input.orderNumber} completed`,
                title: "Booking complete",
                body: `Your booking for ${input.serviceName} is complete. Thank you for booking with ${input.storeName || "us"}.`,
              }
            : {
                subject: `Booking ${input.orderNumber} is pending`,
                title: "Booking pending",
                body: `Your booking request for ${input.serviceName} is awaiting confirmation.`,
              };
  const when = [input.preferredDate, input.preferredTime].filter(Boolean).join(" at ");
  const html = wrapEmail(
    copy.subject,
    [
      heading(copy.title),
      paragraph(`Hi ${escapeHtml(first)},`),
      paragraph(`Booking <strong>${escapeHtml(input.orderNumber)}</strong>: ${escapeHtml(copy.body)}`),
      when ? paragraph(`Requested date and time: ${escapeHtml(when)}`) : "",
      button(siteUrl(), "View booking status"),
    ].join(""),
    input.storeName ? escapeHtml(input.storeName) : undefined,
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    `Booking ${input.orderNumber}: ${copy.body}`,
    when ? `Requested date and time: ${when}` : "",
    "",
    input.storeName || "",
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
  return { subject: copy.subject, html, text };
}
