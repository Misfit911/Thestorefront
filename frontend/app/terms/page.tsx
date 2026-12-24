import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-12 text-sm leading-6">
      <p className="text-xs uppercase tracking-wide text-muted">Effective 24 December 2026</p>
      <h1 className="text-3xl font-medium">Terms and Conditions</h1>
      <p>These terms cover shopping and selling through Customs KE, based in Nairobi, Kenya, by buyers and sellers in Kenya and the United Kingdom (UK). Where a section names a country, it applies to orders from buyers in that country. Contact customsnairobi@gmail.com or 254704416016.</p>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Who is involved</h2>
        <p>Customs KE presents listings from shops. The shop that lists an item is the seller of that item. You are the buyer when you place an order, and the seller when you open or run a shop. Brand names on products describe pre-owned or independently sourced goods. Customs KE is not endorsed by those brands.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Selling on Customs KE</h2>
        <p>To open a shop you must be at least 18 and give accurate details about yourself and your shop. You are responsible for everything done through your shop account.</p>
        <p>You may only list goods you have the right to sell. Counterfeit, stolen, unsafe and unlawful goods are not allowed. Descriptions, photos, prices, sizes, condition and stock must be accurate. You must have permission to use any photo, logo or text you upload.</p>
        <p>Some product texts can be suggested by automated tools. Check them before you publish: you are responsible for what your shop shows.</p>
        <p>You must fulfil confirmed orders, handle returns and complaints fairly, and meet your own tax, licensing, product safety and consumer law duties in the country where you sell. Sellers to UK buyers must show their business name, address and contact details, give the information UK law requires before an order, and honour the UK rights below.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Your shop content</h2>
        <p>You keep ownership of your content. You allow Customs KE to host, display, resize and promote it to run the marketplace, including on social media accounts when you choose to publish there.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Buyer information received by sellers</h2>
        <p>Use buyer details only to fulfil and support their orders, or to meet legal duties. Do not sell them or use them for marketing without the buyer’s consent. Keep them secure, follow the data protection law that applies to you (the Kenya Data Protection Act, 2019, or the UK GDPR and Data Protection Act 2018), and tell us promptly if they are lost or accessed without permission.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Removing listings and closing shops</h2>
        <p>Customs KE may remove a listing, or suspend or close a shop, that breaks these terms or the law or puts others at risk. You can ask us to close your shop. Orders already confirmed must still be completed or refunded.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Orders</h2>
        <p>The item, size, colour, price, delivery fee, and total are shown before you place the order. Prices are in Kenyan shillings for Kenya and pounds sterling for the UK. An order paid electronically is confirmed when the payment succeeds. A cash order is confirmed when the shop accepts it.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Payment</h2>
        <p>You can make an electronic payment or pay in cash, where the shop offers it. Cash is paid at pickup or delivery. Customs KE does not store your card number. If a payment is not made, or is cancelled, reversed, or refused, the shop does not have to fulfil the order.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Delivery and pickup</h2>
        <p>Kenya: delivery inside Nairobi usually takes 1 to 3 days, and elsewhere in Kenya 1 to 5 days. These are estimates and can change.</p>
        <p>UK: the delivery estimate and fee are shown before you order. Unless you agree otherwise, goods must be delivered within 30 days. The goods remain at the seller’s risk until you receive them.</p>
        <p>Pickup is at the shop that listed the item. You need to give a name, phone number, and address that the rider, courier or shop can use.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Returns and refunds in Kenya</h2>
        <p>Write to customsnairobi@gmail.com with the order number, and photos where you can, if an item is damaged, defective, or not what you ordered. A replacement, a reshipment, or a refund depends on the item and what the shop can do. A change-of-mind return is not promised for every listing. Nothing here removes a right that Kenyan consumer law keeps for you.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Cancellation and returns in the UK</h2>
        <p>When you buy from a business seller, you can cancel for any reason from the time you order until 14 days after you receive the goods, including pickup orders. Tell the shop or email customsnairobi@gmail.com with a clear statement and your order number.</p>
        <p>Send the goods back within 14 days of telling us. You pay the return cost unless the goods are faulty or not as described. You are refunded, including standard delivery, within 14 days of the goods or proof of return being received. A deduction may be made for handling beyond what is needed to check them.</p>
        <p>This right does not cover personalised or perishable goods, or sealed hygiene items once unsealed.</p>
        <p>Under the Consumer Rights Act 2015, goods must be of satisfactory quality, fit for purpose and as described. You can reject faulty goods for a refund within 30 days, and may be entitled to repair, replacement, a price reduction or a refund after that.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Accounts and acceptable use</h2>
        <p>Details you give must be yours and kept up to date. Do not use another person’s account, place orders you do not intend to pay, or interfere with checkout, payment, or the security of the site.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Liability</h2>
        <p>Listings are prepared by the shop that sells them. Customs KE is not liable for a loss that the law allows a platform to exclude, and it does not limit liability that Kenyan or UK law says cannot be limited. This includes liability for death or personal injury caused by negligence, for fraud, and your statutory consumer rights.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Contact</h2>
        <p>Questions about an order, a shop, a delivery, or these terms: customsnairobi@gmail.com or 254704416016. Customs KE, Nairobi, Kenya. These terms follow the laws of Kenya. If you are a consumer in the UK, you keep the protection of the law where you live and can bring a claim in your local courts.</p>
      </section>
      <p><Link className="underline" href="/privacy">Privacy Policy</Link></p>
    </main>
  );
}