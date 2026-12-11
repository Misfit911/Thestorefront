export const runtime = "nodejs";

export async function GET(request: Request) {
  const name = new URL(request.url).searchParams.get("name") ?? "S";
  const letter = (name.trim().charAt(0) || "S").toUpperCase().replace(/[^A-Za-z0-9]/g, "S");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#111111"/><text x="32" y="42" text-anchor="middle" font-size="32" fill="#ffffff" font-family="Arial, sans-serif">${letter}</text></svg>`;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
