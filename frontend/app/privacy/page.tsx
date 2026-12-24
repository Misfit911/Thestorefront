import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-12 text-sm leading-6">
      <p className="text-xs uppercase tracking-wide text-muted">Effective 24 December 2026</p>
      <h1 className="text-3xl font-medium">Privacy Policy</h1>
      <p>Customs KE, Nairobi, Kenya, is the controller for personal data collected on this site. Write to customsnairobi@gmail.com or call 254704416016. This notice covers buyers and sellers in Kenya and the United Kingdom (UK). We follow the Kenya Data Protection Act, 2019, and, for people in the UK, the UK GDPR, the Data Protection Act 2018 and related privacy laws.</p>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Buyer data we collect</h2>
        <p>We collect the name, email, phone number, and delivery or pickup address you enter, the orders you place, whether you pay electronically or in cash, the payment status, and, if you allow them, notification subscriptions for a shop. We do not store card numbers.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Seller data we collect</h2>
        <p>We collect your name, email, phone number and sign-in details (including basic profile details if you sign in with Google); your shop name, logo, address and settings; your listings, photos, prices and drafts; your orders and sales records; your notification subscriptions; and details of social media accounts you connect.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Why we use it</h2>
        <p>We use this data to take and fulfil orders, arrange delivery or pickup, confirm payment, send order and verification messages, create and run shops, help prepare product descriptions and prices, publish to social media when a seller asks, prevent misuse, and meet legal duties. The legal bases are performing our contract with you or taking steps you request before it, our legitimate interests in running a safe marketplace and preventing misuse, your consent where we ask for it (which you can withdraw), and our legal duties in Kenya and the UK. Without the details needed for an order or shop, we cannot provide it.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">What the public can see</h2>
        <p>Your shop name, logo, listings and any shop contact or pickup details you publish can be seen by anyone, including in our shop directory. Content you publish to social media is also covered by that platform’s privacy terms.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Who else sees it</h2>
        <p>The shop that listed an item receives what it needs to process and hand over the order. A delivery rider or courier may receive your name, phone, and address. Electronic payment details are passed on only as needed to complete and confirm the payment. Services that host the site, sign you in, send messages, or generate product text and prices process data for those tasks. We may disclose data where the law requires it. We do not sell personal data.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">International transfers</h2>
        <p>We are based in Kenya, so data about people in the UK is processed there, and some services we use may process data in other countries. We transfer data only as Kenyan and UK law allow, using safeguards such as approved contract terms where required. Email us for details.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">How long we keep it</h2>
        <p>Order, shop and account records stay for as long as we need them to run the marketplace and to meet legal duties, and are then deleted or anonymised. This includes records of a closed shop that we must keep. A verification code is stored only as a hash and expires after about 10 minutes.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Your rights</h2>
        <p>Buyers and sellers can ask for a copy of their data, ask us to correct or delete it, and object to how we use it. We may need to keep some data by law. Start by writing to customsnairobi@gmail.com.</p>
        <p>People in the UK can also ask us to restrict use of their data or to provide it in a portable format. We respond to requests within one month unless the law allows longer.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Complaints</h2>
        <p>Email customsnairobi@gmail.com with “Data complaint” in the subject. We will acknowledge it within 30 days, look into it without undue delay and tell you the outcome.</p>
        <p>You can also complain to the Office of the Data Protection Commissioner in Kenya, or to the Information Commissioner’s Office in the UK (ico.org.uk).</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Cookies</h2>
        <p>A necessary cookie keeps you signed in and remembers this notice. Optional cookies are used only if you accept them. You can choose only necessary cookies, or clear the saved choice in your browser. Blocking the necessary cookie can sign you out.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Contact</h2>
        <p>Customs KE, Nairobi, Kenya. customsnairobi@gmail.com. 254704416016.</p>
      </section>
      <p><Link className="underline" href="/terms">Terms and Conditions</Link></p>
    </main>
  );
}