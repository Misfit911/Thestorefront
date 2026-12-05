import { resolveImageSrc } from "@/lib/images";

export function siteOrigin() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://customskenya.com").replace(/\/$/, "");
}

export function authOrigin(request: Request) {
  const url = new URL(request.url);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return url.origin;
  return siteOrigin();
}

export function absoluteUrl(path: string) {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${siteOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function absoluteImageUrl(value: string | null | undefined) {
  const resolved = resolveImageSrc(value);
  if (!resolved) return "";
  return absoluteUrl(resolved);
}

export function productPath(slug: string, productId: string) {
  return `/${slug}/p/${productId}`;
}
