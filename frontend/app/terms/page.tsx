import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-12 text-sm leading-6">
      <p className="text-xs uppercase tracking-wide text-muted">Effective 7 December 2026</p>
      <h1 className="text-3xl font-medium">Terms and Conditions</h1>
      <p>These terms cover shopping and selling through Customs Kenya, Nairobi, Kenya. Contact customsnairobi@gmail.com or 254704416016.</p>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Who is involved</h2>
        <p>Customs Kenya presents listings from shops. The shop that lists an item is the seller of that item. You are the buyer when you place an order. Brand names on products describe pre-owned or independently sourced goods. Customs Kenya is not endorsed by those brands.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Orders</h2>
        <p>The item, size, colour, price, delivery fee, and total are shown before you place the order. Prices are in Kenyan shillings. An order is confirmed when electronic payment succeeds. Placing an order without payment does not reserve the item.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Payment</h2>
        <p>You can pay by M-Pesa or by card. Customs Kenya does not store your card number. If a payment is cancelled, reversed, or refused, the shop does not have to fulfil the order.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Delivery and pickup</h2>
        <p>Delivery inside Nairobi usually takes 1 to 3 days. Delivery elsewhere in Kenya usually takes 1 to 5 days. Timing is an estimate and can change. Pickup is at the shop that listed the item. You need to give a name, phone number, and address that the rider or the shop can use.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Returns</h2>
        <p>Write to customsnairobi@gmail.com with the order number, and photos where you can, if an item is damaged, defective, or not what you ordered. A replacement, a reshipment, or a refund depends on the item and what the shop can do. A change-of-mind return is not promised for every listing. Nothing here removes a right that Kenyan consumer law keeps for you.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Accounts and acceptable use</h2>
        <p>Details you give must be yours and kept up to date. Do not use another person’s account, place orders you do not intend to pay, or interfere with checkout, payment, or the security of the site.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Liability</h2>
        <p>Listings are prepared by the shop that sells them. Customs Kenya is not liable for a loss that the law allows a platform to exclude, and it does not limit liability that Kenyan law says cannot be limited.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Contact</h2>
        <p>Questions about an order, a delivery, or these terms: customsnairobi@gmail.com or 254704416016. Customs Kenya, Nairobi, Kenya. Matters these terms do not cover follow the laws of Kenya.</p>
      </section>
      <p><Link className="underline" href="/privacy">Privacy Policy</Link></p>
    </main>
  );
}
