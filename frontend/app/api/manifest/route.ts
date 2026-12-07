import { getStoreBySlug } from "@/lib/db/queries";
import { resolveImageSrc } from "@/lib/images";

export const runtime = "nodejs";

const SHOP = /^\/([a-z0-9]+(?:[_-][a-z0-9]+)*)\/?$/;

export async function GET(request: Request) {
  const start = new URL(request.url).searchParams.get("start") ?? "/admin";
  const studioStart = start.match(/^\/([a-z0-9]+(?:[_-][a-z0-9]+)*)\/studio\/?$/);
  if (studioStart) {
    const store = await getStoreBySlug(studioStart[1]).catch(() => null);
    const name = store?.companyName ? `${store.companyName} Studio` : "Commerce Studio";
    const logo = resolveImageSrc(store?.logo) || "/mark.svg";
    const icon = logo.endsWith(".svg") ? logo : `/api/favicon?src=${encodeURIComponent(logo)}&size=192`;
    const iconLarge = logo.endsWith(".svg") ? logo : `/api/favicon?src=${encodeURIComponent(logo)}&size=512`;
    return Response.json(
      {
        name,
        short_name: "Studio",
        start_url: `/${studioStart[1]}/studio`,
        scope: `/${studioStart[1]}/studio`,
        display: "standalone",
        background_color: "#07111f",
        theme_color: "#07111f",
        icons: [
          { src: icon, sizes: "192x192", type: logo.endsWith(".svg") ? "image/svg+xml" : "image/png", purpose: "any" },
          { src: iconLarge, sizes: "512x512", type: logo.endsWith(".svg") ? "image/svg+xml" : "image/png", purpose: "any" },
        ],
      },
      { headers: { "Content-Type": "application/manifest+json" } },
    );
  }
  const shop = SHOP.exec(start);
  if (shop && !start.endsWith("/admin")) {
    const store = await getStoreBySlug(shop[1]).catch(() => null);
    const name = store?.companyName || "Shop";
    const logo = resolveImageSrc(store?.logo) || "/mark.svg";
    const icon = (size: number) => `/api/favicon?src=${encodeURIComponent(logo)}&size=${size}`;
    return Response.json(
      {
        name,
        short_name: name,
        start_url: `/${shop[1]}`,
        scope: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: icon(192), sizes: "192x192", type: "image/png", purpose: "any" },
          { src: icon(512), sizes: "512x512", type: "image/png", purpose: "any" },
        ],
      },
      { headers: { "Content-Type": "application/manifest+json" } },
    );
  }
  const safe = /^\/admin$|^\/[a-z0-9]+(?:[_-][a-z0-9]+)*\/admin$/.test(start) ? start : "/admin";
  return Response.json(
    {
      name: "Customs Kenya Studio",
      short_name: "Studio",
      start_url: safe,
      scope: "/",
      display: "standalone",
      background_color: "#111111",
      theme_color: "#111111",
      icons: [
        { src: "/mark.svg", sizes: "192x192", type: "image/svg+xml", purpose: "any" },
        { src: "/mark.svg", sizes: "512x512", type: "image/svg+xml", purpose: "any" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
