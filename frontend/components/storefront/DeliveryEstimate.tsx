"use client";

import { useMemo } from "react";
import { Truck } from "lucide-react";
import {
  combineDeliveryEstimates,
  estimateDelivery,
  formatEstimateDateRange,
  formatEstimateDays,
  type DeliveryEstimateConfig,
} from "@/lib/delivery-estimate";

type DeliveryEstimateProps = {
  config?: DeliveryEstimateConfig | null;
  configs?: Array<DeliveryEstimateConfig | null | undefined>;
  destination?: string | null;
  variant?: "product" | "checkout";
  className?: string;
};

export function DeliveryEstimate({
  config,
  configs,
  destination,
  variant = "product",
  className = "",
}: DeliveryEstimateProps) {
  const estimate = useMemo(() => {
    const trimmed = destination?.trim() || null;
    const now = new Date();
    if (configs && configs.length > 0) {
      return combineDeliveryEstimates(configs.map((entry) => estimateDelivery(entry, trimmed, now)));
    }
    return estimateDelivery(config, trimmed, now);
  }, [config, configs, destination]);

  if (!estimate.configured) {
    if (variant === "checkout") return null;
    return (
      <p className={`flex items-center gap-1.5 text-xs text-muted ${className}`.trim()}>
        <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Delivery estimate available at checkout.</span>
      </p>
    );
  }

  const daysLabel = formatEstimateDays(estimate.minDays, estimate.maxDays);
  const dateRangeLabel =
    estimate.zone !== null ? formatEstimateDateRange(estimate.minDate, estimate.maxDate) : "";

  return (
    <div className={`flex items-start gap-1.5 text-xs text-muted ${className}`.trim()}>
      <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <div className="space-y-0.5">
        <p>
          Estimated delivery: {daysLabel}
          {variant === "checkout" && dateRangeLabel ? ` (${dateRangeLabel})` : ""}
        </p>
        {estimate.zone === null ? (
          <p>Choose your location at checkout for a better estimate.</p>
        ) : null}
      </div>
    </div>
  );
}
