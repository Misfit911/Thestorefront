import { Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { CookieBar } from "@/components/cookie-bar";
import { PackageCarousel } from "@/components/package-carousel";
import { AnimatedHeadline } from "@/components/homepage/animated-headline";
import { MediaImage } from "@/components/media-image";
import { SiteFooter } from "@/components/site-footer";
import { loadPlatformSettings } from "@/lib/db/queries";

export const revalidate = 60;

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap" });

const WHATSAPP = "https://wa.me/254704416016";

const chat = [
  { from: "buyer", text: "Hi, how much is the black bag?" },
  { from: "seller", text: "2,500" },
  { from: "buyer", text: "Do you have it in brown?" },
  { from: "buyer", text: "Hello??" },
  { from: "buyer", text: "How do I pay? And can you deliver to Rongai?" },
];

const order = [
  ["Item", "Tote bag, brown"],
  ["Price", "KSh 2,500"],
  ["Delivery", "Rongai"],
  ["Payment", "Received"],
  ["Stock left", "3"],
];

export default async function HomePage() {
  let logo = "";
  let name = "Customs KE";
  try {
    const platform = await loadPlatformSettings();
    logo = platform?.logo || "";
    name = platform?.companyName || name;
  } catch (error) {
    console.error(error);
  }

  const button =
    "inline-block rounded-full px-7 py-4 text-lg font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";

  return (
    <main className={`${display.className} min-h-screen overflow-x-clip bg-[#14205C] text-white`}>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <div className="flex items-center gap-3">
          {logo ? <MediaImage src={logo} alt="" className="h-10 w-auto" /> : null}
          <span className="text-xl font-extrabold tracking-tight">{name}</span>
        </div>
        <Link href="/shops" className="font-bold underline underline-offset-4">
          Visit open shops
        </Link>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-20 pt-8 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <AnimatedHeadline />
          <p className="mt-6 max-w-lg text-xl leading-snug">
            Give your customers a shop where they can see prices, order, pay and arrange delivery.
            You keep track of stock and orders in one place.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#packages" className={`${button} bg-[#FFC21A] text-[#14205C]`}>
              Try it free for 30 days
            </a>
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={`${button} border-2 border-white`}>
              Ask us on WhatsApp
            </a>
          </div>
        </div>

        {/* The one memorable thing: flip between selling in DMs and selling from a shop. CSS only. */}
        <div className="grid w-full max-w-md grid-cols-2 gap-2 justify-self-center rounded-[2rem] bg-[#F4F6FF] p-3 text-[#14205C]">
          <input type="radio" name="view" id="view-dm" defaultChecked className="peer/dm sr-only" />
          <input type="radio" name="view" id="view-shop" className="peer/shop sr-only" />
          <label
            htmlFor="view-dm"
            className="cursor-pointer rounded-full px-4 py-3 flex items-center justify-center text-center font-bold peer-checked/dm:bg-[#14205C] peer-checked/dm:text-white peer-focus-visible/dm:ring-4 peer-focus-visible/dm:ring-[#FFC21A]"
          >
            Selling in DMs
          </label>
          <label
            htmlFor="view-shop"
            className="cursor-pointer rounded-full px-4 py-3 text-center font-bold peer-checked/shop:bg-[#FFC21A] peer-focus-visible/shop:ring-4 peer-focus-visible/shop:ring-[#14205C]"
          >
            With your shop
          </label>

          <ul className="col-span-2 hidden min-h-[22rem] flex-col justify-end gap-3 p-3 peer-checked/dm:flex">
            {chat.map((message) => (
              <li
                key={message.text}
                className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                  message.from === "buyer" ? "self-start bg-white" : "self-end bg-[#14205C] text-white"
                }`}
              >
                {message.text}
              </li>
            ))}
          </ul>

          <div className="col-span-2 hidden min-h-[22rem] flex-col justify-center p-3 peer-checked/shop:flex">
            <p className="text-4xl font-extrabold leading-none tracking-tighter">One order. No back and forth.</p>
            <dl className="mt-6">
              {order.map(([label, value]) => (
                <div key={label} className="flex justify-between border-b border-[#14205C]/15 py-3">
                  <dt>{label}</dt>
                  <dd className="font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="col-span-2 pb-1 text-center text-sm">An example sale</p>
        </div>
      </section>

      <section id="packages" aria-labelledby="packages-title" className="scroll-mt-6 bg-[#071422] py-16">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 id="packages-title" className="text-4xl font-extrabold tracking-tighter text-[#FFC21A] sm:text-6xl">
            Pick your package
          </h2>
          <p className="mt-4 text-lg">
            Every package is free for 30 days. Setup is optional on Link and Growth. Custom Brand
            includes setup because we load the catalogue with you.
          </p>
        </div>
        <div className="mt-8">
          <PackageCarousel />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="max-w-2xl text-4xl font-extrabold leading-none tracking-tighter sm:text-6xl">
          Not sure which one fits your shop?
        </h2>
        <p className="mt-5 max-w-md text-xl">Tell us what you sell and we’ll help you choose.</p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={`${button} bg-[#FFC21A] text-[#14205C]`}>
            Message us on WhatsApp
          </a>
          <a href="mailto:customsnairobi@gmail.com" className="font-bold underline underline-offset-4">
            Email us
          </a>
        </div>
      </section>
      <SiteFooter />
      <CookieBar />
    </main>
  );
}