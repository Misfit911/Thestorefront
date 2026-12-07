import { MediaImage } from "@/components/media-image";

export function ShopMark({ name, logo, className = "h-9 w-9" }: { name: string; logo: string; className?: string }) {
  const initial = (name.trim().charAt(0) || "S").toUpperCase();
  if (!logo.trim()) {
    return (
      <span className={`inline-grid shrink-0 place-items-center rounded-full bg-canvas text-sm font-semibold text-ink ${className}`} aria-hidden>
        {initial}
      </span>
    );
  }
  return <MediaImage src={logo} alt="" className={`${className} shrink-0 rounded-full object-cover`} />;
}
