import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-12 text-sm leading-6">
      <p className="text-xs uppercase tracking-wide text-muted">Effective 7 December 2026</p>
      <h1 className="text-3xl font-medium">Privacy Policy</h1>
      <p>Customs Kenya, Nairobi, Kenya, is the controller for personal data collected on this site. Write to customsnairobi@gmail.com or call 254704416016. This notice follows the Data Protection Act, 2019.</p>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Data we collect</h2>
        <p>We collect the name, email, phone number, and delivery or pickup address you enter, the orders you place, the status of M-Pesa or card payments, and, if you allow them, notification subscriptions for a shop. We do not store card numbers. A shop owner also gives a name, shop name, email, and password, or a Google profile, when opening Commerce Studio.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Why we use it</h2>
        <p>We use this data to take and fulfil orders, arrange delivery or pickup in Kenya, confirm payment, send order and verification messages, run the shop you create, and meet legal duties. The legal bases are your request to buy or open a shop, our legitimate interest in running the marketplace, and duties under Kenyan law.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Who else sees it</h2>
        <p>The shop that listed the item receives what it needs to pack and hand over the order. A payment provider receives what it needs to take M-Pesa or card payment. A delivery rider may receive your name, phone, and address. We do not sell personal data.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">How long we keep it</h2>
        <p>Order and account records stay for as long as we need them to run the shop and to meet legal duties, and are then deleted or anonymised. A verification code is stored only as a hash and expires after about 10 minutes.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Your rights</h2>
        <p>You can ask what data we hold, ask for a correction, or ask us to delete data we do not have to keep. You can also object or complain to the Office of the Data Protection Commissioner. Start by writing to customsnairobi@gmail.com.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Cookies</h2>
        <p>A necessary cookie keeps you signed in and remembers this notice. Optional cookies are used only if you accept them. You can choose only necessary cookies, or clear the saved choice in your browser. Blocking the necessary cookie can sign you out.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Contact</h2>
        <p>Customs Kenya, Nairobi, Kenya. customsnairobi@gmail.com. 254704416016.</p>
      </section>
      <p><Link className="underline" href="/terms">Terms and Conditions</Link></p>
    </main>
  );
}
