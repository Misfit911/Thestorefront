import { CookieBar } from "@/components/cookie-bar";
import { PackageCarousel } from "@/components/package-carousel";
import { AnimatedHeadline } from "@/components/homepage/animated-headline";
import { MediaImage } from "@/components/media-image";
import { SiteFooter } from "@/components/site-footer";
import { loadPlatformSettings } from "@/lib/db/queries";

export const revalidate = 60;

export default async function HomePage() {
  let logo = "";
  let name = "Customs KE - Your Online Patreon";
  try {
    const platform = await loadPlatformSettings();
    logo = platform?.logo || "";
    name = platform?.companyName || name;
  } catch {
    logo = "";
  }
  return (
    <main className="min-h-screen  bg-[#071422] text-canvas">
      <section className="relative left-1/2 right-1/2 -mx-[50vw] w-screen max-w-none items-center justify-items-center px-6 py-16">
        {logo ? <MediaImage src={logo} alt={name} className="mb-6 h-20 w-auto" /> : null}
        <p className="text-[14px] text-white font-black uppercase tracking-[0.18em] text-transparent">
          {name}
        </p>
        <AnimatedHeadline />
        <p className="mt-5 max-w-2xl text-[17px] text-[#d5e4ee] ">
        Whether you sell through social media or run a physical shop, Customs KE gives you an AI-powered online storefront to showcase products, attract customers and manage orders, inventory, payments and deliveries.
        </p>
        <p className="mt-4 text-justify max-w-2xl text-[17px] text-[#d5e4ee]">
          Pick a package and use it FREE for 30 days. Link and Growth setup are optional. Custom Brand includes setup because we load the catalogue with you.
        </p>
      </section>

      {/* Carousel: its own section, full viewport width, side cards clipped at the screen edge */}
      <section aria-label="Packages" className="w-full overflow-x-clip">
        <PackageCarousel />
      </section>

      <section className="relative left-1/2 right-1/2 -mx-[50vw] w-screen max-w-none items-center justify-items-center px-6 py-16">
        <p className="text-sm text-[#9fd7e2]">
          Have any questions? Contact us at our{" "}
          <a className="underline" href="mailto:customsnairobi@gmail.com">email</a>
          {" "}or{" "}
          <a className="underline" href="https://wa.me/254704416016" target="_blank" rel="noopener noreferrer">WhatsApp number</a>.
        </p>
      </section>
      <SiteFooter />
      <CookieBar />
    </main>
  );
}
