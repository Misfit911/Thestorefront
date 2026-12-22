import { formatMoney } from "@/lib/money";
import { isMembersOnly, unitPriceCents, type PricedProduct } from "@/lib/pricing";
import { shouldHideServicePrice } from "@/lib/services";
import { useStore } from "@/components/storefront/context";

export function ProductPrice({
  product,
  member,
  quantity = 1,
  tone = "plain",
}: {
  product: PricedProduct & { listingKind?: string | null };
  member: boolean;
  quantity?: number;
  tone?: "card" | "sheet" | "plain";
}) {
  const currency = useStore().data.settings.currency;
  const memberPrices = useStore().data.settings.plan !== "link";
  if (shouldHideServicePrice(product)) return null;
  const priced = memberPrices ? product : { ...product, membersOnly: false };
  const guestDeal = isMembersOnly(priced) && !member;
  const pay = unitPriceCents(priced, member) * quantity;
  const mainClass =
    tone === "card" ? "mt-2 text-[15px] font-medium" : tone === "sheet" ? "mt-2 text-lg" : "font-medium";
  const sale =
    !priced.membersOnly && priced.compareAtPriceCents != null && priced.compareAtPriceCents > priced.priceCents;
  return (
    <div>
      <p className={mainClass}>{formatMoney(pay, currency)}</p>
      {guestDeal ? (
        <p className="text-sm">
          <span>{formatMoney(priced.priceCents * quantity, currency)}</span>{" "}
          <span className="font-medium text-member">Members only</span>
        </p>
      ) : sale && priced.compareAtPriceCents ? (
        <p className="text-sm text-muted line-through">{formatMoney(priced.compareAtPriceCents * quantity, currency)}</p>
      ) : null}
    </div>
  );
}
