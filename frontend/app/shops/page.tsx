import { Bricolage_Grotesque } from "next/font/google";
import { MediaImage } from "@/components/media-image";
import { CookieBar } from "@/components/cookie-bar";
import { ShopsDirectory } from "@/components/shops-directory";
import { SiteFooter } from "@/components/site-footer";
import { listDirectoryStores, loadPlatformSettings, type DirectoryStore } from "@/lib/db/queries";

export const revalidate = 60;
export const runtime = "nodejs";

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap" });

type Platform = Awaited<ReturnType<typeof loadPlatformSettings>>;

async function loadDirectory(): Promise<{ platform: Platform; stores: DirectoryStore[] } | null> {
  try {
    return await Promise.all([loadPlatformSettings(), listDirectoryStores()]).then(([platform, stores]) => ({ platform, stores }));
  } catch (error) {
    console.error(error);
    return null;
  }
}

export default async function ShopsPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const [query, directory] = await Promise.all([searchParams, loadDirectory()]);
  const initialCountry = query.country === "GB" ? "GB" : "KE";

  if (!directory) {
    return (
      <main className={`${display.className} flex min-h-screen flex-col items-center justify-center bg-[#14205C] px-6 text-center text-white`}>
        <h1 className="text-6xl font-extrabold tracking-tighter text-[#FFC21A]">Customs KE</h1>
        <p className="mt-4 max-w-sm text-lg">The directory is not available yet. Finish database setup, then refresh.</p>
      </main>
    );
  }

  const { platform, stores } = directory;
  const name = platform?.companyName || "Customs KE";

  return (
    <main className={`${display.className} min-h-screen bg-[#F4F6FF] text-[#14205C]`}>
      <header className="bg-[#14205C] px-6 pb-20 pt-10 text-white sm:pb-28">
        <div className="mx-auto my-12 max-w-6xl">
          {/* {platform?.logo ? (
            <span className="inline-flex">
              <MediaImage src={platform.logo} alt="" className="h-8 w-auto" />
            </span>
          ) : null} */}
          <h1 className="mt-10 break-words text-[clamp(3.5rem,13vw,10rem)] font-extrabold leading-[0.85] tracking-tighter text-[#FFC21A]">
            {name}
          </h1>
          <p className="mt-8 max-w-md text-xl leading-snug sm:text-2xl">
            Every shop has its own front door. Pick one and step inside.
          </p>
        </div>
      </header>

      <section aria-label="Shops" className="mx-auto max-w-6xl px-6 py-14 sm:py-20">
        <ShopsDirectory stores={stores} initialCountry={initialCountry} />
      </section>
      <SiteFooter />
      <CookieBar />
    </main>
  );
}
