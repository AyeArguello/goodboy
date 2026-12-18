import { z } from "zod";
import type { SizeBucket } from "./appointment";

export type PriceDisplayMode = "fixed" | "range" | "from";

export const PRICE_DISPLAY_MODES: readonly PriceDisplayMode[] = [
  "fixed",
  "range",
  "from",
] as const;

export const PRICE_DISPLAY_MODE_LABELS: Record<PriceDisplayMode, string> = {
  fixed: "Precio fijo",
  range: "Rango",
  from: "Desde",
};

export const SERVICE_PRICE_SIZES: readonly SizeBucket[] = [
  "pequeno",
  "mediano",
  "grande",
] as const;

export const MAX_PRICE_ARS = 10_000_000;

export interface ServicePriceItem {
  sizeBucket: SizeBucket;
  displayMode: PriceDisplayMode;
  minPriceArs: number;
  maxPriceArs: number | null;
  depositArs: number;
}

export type ServicePricingMap = Record<SizeBucket, ServicePriceItem>;

/**
 * Fallback pricing used when Supabase is unreachable or not configured (for
 * example during local landing-only development or build-time prerendering).
 */
export const DEFAULT_SERVICE_PRICING: ServicePricingMap = {
  pequeno: {
    sizeBucket: "pequeno",
    displayMode: "range",
    minPriceArs: 30000,
    maxPriceArs: 40000,
    depositArs: 15000,
  },
  mediano: {
    sizeBucket: "mediano",
    displayMode: "range",
    minPriceArs: 40000,
    maxPriceArs: 50000,
    depositArs: 20000,
  },
  grande: {
    sizeBucket: "grande",
    displayMode: "range",
    minPriceArs: 60000,
    maxPriceArs: 70000,
    depositArs: 30000,
  },
};

/** Deterministic es-AR thousands separator ("30.000") across Node and browsers. */
export function formatArsNumber(amount: number): string {
  const rounded = Math.round(amount);
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Suggested deposit: 50% of the base/minimum price, rounded to whole ARS. */
export function suggestedDepositArs(minPriceArs: number): number {
  if (!Number.isFinite(minPriceArs) || minPriceArs <= 0) return 0;
  return Math.round(minPriceArs * 0.5);
}

export interface FormattedPriceDisplay {
  prefix: string | null;
  currency: "ARS";
  amount: string;
  fullText: string;
}

/**
 * Formats one size's indicative price in the site's ARS style:
 * - fixed: ARS 30.000
 * - range: ARS 30.000–40.000
 * - from:  Desde ARS 30.000
 */
export function formatPriceDisplay(
  item: Pick<ServicePriceItem, "displayMode" | "minPriceArs" | "maxPriceArs">,
): FormattedPriceDisplay {
  const minText = formatArsNumber(item.minPriceArs);

  if (item.displayMode === "range" && item.maxPriceArs !== null) {
    const amount = `${minText}–${formatArsNumber(item.maxPriceArs)}`;
    return {
      prefix: null,
      currency: "ARS",
      amount,
      fullText: `ARS ${amount}`,
    };
  }

  if (item.displayMode === "from") {
    return {
      prefix: "Desde",
      currency: "ARS",
      amount: minText,
      fullText: `Desde ARS ${minText}`,
    };
  }

  return {
    prefix: null,
    currency: "ARS",
    amount: minText,
    fullText: `ARS ${minText}`,
  };
}

/**
 * Computes the Schema.org LocalBusiness `priceRange` summary from the three
 * configured sizes (e.g. "ARS 30.000–70.000" or "Desde ARS 30.000").
 */
export function formatJsonLdPriceRange(pricing: ServicePricingMap): string {
  const items = SERVICE_PRICE_SIZES.map((size) => pricing[size]);
  const lowest = Math.min(...items.map((i) => i.minPriceArs));
  const hasOpenUpperBound = items.some((i) => i.displayMode === "from");
  if (hasOpenUpperBound) {
    return `Desde ARS ${formatArsNumber(lowest)}`;
  }
  const highest = Math.max(
    ...items.map((i) =>
      i.displayMode === "range" && i.maxPriceArs
        ? i.maxPriceArs
        : i.minPriceArs,
    ),
  );
  if (highest <= lowest) {
    return `ARS ${formatArsNumber(lowest)}`;
  }
  return `ARS ${formatArsNumber(lowest)}–${formatArsNumber(highest)}`;
}

export function depositBySizeFromPricing(
  pricing: ServicePricingMap,
): Record<SizeBucket, number> {
  return {
    pequeno: pricing.pequeno.depositArs,
    mediano: pricing.mediano.depositArs,
    grande: pricing.grande.depositArs,
  };
}

/**
 * Public wording of the deposit rule. Keeps the "50%" phrasing when every
 * size's deposit matches 50% of its base price; otherwise states the exact
 * per-size amounts without claiming a fixed percentage.
 */
export function formatDepositRuleText(pricing: ServicePricingMap): string {
  const allHalf = SERVICE_PRICE_SIZES.every(
    (size) =>
      pricing[size].depositArs ===
      suggestedDepositArs(pricing[size].minPriceArs),
  );
  const breakdown = `Pequeño ARS ${formatArsNumber(pricing.pequeno.depositArs)} · Mediano ARS ${formatArsNumber(pricing.mediano.depositArs)} · Grande ARS ${formatArsNumber(pricing.grande.depositArs)}`;
  return allHalf
    ? `el 50% del monto según el tamaño (${breakdown})`
    : `según el tamaño (${breakdown})`;
}

const positiveArsInt = z
  .number({ message: "Ingresá un monto válido en pesos." })
  .int("El monto debe ser un número entero.")
  .positive("El monto debe ser mayor a 0.")
  .max(
    MAX_PRICE_ARS,
    `El monto no puede superar ARS ${formatArsNumber(MAX_PRICE_ARS)}.`,
  );

export const servicePriceItemSchema = z
  .object({
    sizeBucket: z.enum(["pequeno", "mediano", "grande"]),
    displayMode: z.enum(["fixed", "range", "from"]),
    minPriceArs: positiveArsInt,
    maxPriceArs: positiveArsInt.nullable(),
    depositArs: positiveArsInt,
  })
  .superRefine((val, ctx) => {
    if (val.displayMode === "range") {
      if (val.maxPriceArs === null) {
        ctx.addIssue({
          code: "custom",
          path: ["maxPriceArs"],
          message: "Ingresá el precio máximo del rango.",
        });
      } else if (val.maxPriceArs <= val.minPriceArs) {
        ctx.addIssue({
          code: "custom",
          path: ["maxPriceArs"],
          message: "El precio máximo debe ser mayor al mínimo.",
        });
      }
    } else if (val.maxPriceArs !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["maxPriceArs"],
        message: "Solo el modo rango usa precio máximo.",
      });
    }
  });

export const servicePricesUpdateSchema = z
  .array(servicePriceItemSchema)
  .length(3, "Deben configurarse los tres tamaños.")
  .refine(
    (items) => new Set(items.map((i) => i.sizeBucket)).size === 3,
    "No puede haber tamaños repetidos.",
  );

export function normalizePricingRows(
  rows: readonly {
    size_bucket: string;
    display_mode: string;
    min_price_ars: number;
    max_price_ars: number | null;
    deposit_ars: number;
  }[],
): ServicePricingMap {
  const result: ServicePricingMap = {
    pequeno: { ...DEFAULT_SERVICE_PRICING.pequeno },
    mediano: { ...DEFAULT_SERVICE_PRICING.mediano },
    grande: { ...DEFAULT_SERVICE_PRICING.grande },
  };

  for (const row of rows) {
    const parsed = servicePriceItemSchema.safeParse({
      sizeBucket: row.size_bucket,
      displayMode: row.display_mode,
      minPriceArs: Number(row.min_price_ars),
      maxPriceArs:
        row.max_price_ars === null || row.max_price_ars === undefined
          ? null
          : Number(row.max_price_ars),
      depositArs: Number(row.deposit_ars),
    });
    if (parsed.success) {
      result[parsed.data.sizeBucket] = parsed.data;
    }
  }

  return result;
}
