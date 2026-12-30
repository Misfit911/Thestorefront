import { resolveImageSrc } from "@/lib/images";

function sizedSrc(src: string, width?: number) {
  const resolved = resolveImageSrc(src);
  if (!width || !resolved.startsWith("/api/media/") || resolved.includes("?")) return resolved;
  return `${resolved}?w=${width}`;
}

export function MediaImage({
  src,
  alt,
  className,
  onLoad,
  ref,
  width,
  loading,
}: {
  src: string;
  alt: string;
  className?: string;
  onLoad?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  ref?: React.Ref<HTMLImageElement>;
  width?: number;
  loading?: "lazy" | "eager";
}) {
  if (!src) return null;
  return <img ref={ref} src={sizedSrc(src, width)} alt={alt} className={className} onLoad={onLoad} loading={loading} />;
}
