import "server-only";
import { getPublicSupabaseClient } from "@/lib/supabase/public";
import type { SizeBucket } from "@/lib/domain/appointment";
import {
  DEFAULT_SERVICE_PRICING,
  normalizePricingRows,
  type ServicePricingMap,
} from "@/lib/domain/pricing";

interface ServicePriceRow {
  size_bucket: string;
  display_mode: string;
  min_price_ars: number;
  max_price_ars: number | null;
  deposit_ars: number;
}

/**
 * Reads the configurable indicative prices and per-size deposits from
 * `service_prices`. Public data (readable by anon), so it never throws: if
 * Supabase is not configured or temporarily unavailable, the site falls back
 * to DEFAULT_SERVICE_PRICING so `/` and `/turnos` keep rendering.
 */
export async function getPublicPricing(): Promise<ServicePricingMap> {
  try {
    const { data, error } = await getPublicSupabaseClient()
      .from("service_prices")
      .select(
        "size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars",
      );
    if (error || !data || data.length === 0) {
      return DEFAULT_SERVICE_PRICING;
    }
    return normalizePricingRows(data as ServicePriceRow[]);
  } catch {
    return DEFAULT_SERVICE_PRICING;
  }
}

export async function getDepositAmountForSize(
  size: SizeBucket,
): Promise<number> {
  const pricing = await getPublicPricing();
  return pricing[size].depositArs;
}
