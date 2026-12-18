import { describe, expect, it } from "vitest";
import {
  DEFAULT_SERVICE_PRICING,
  formatArsNumber,
  formatDepositRuleText,
  formatJsonLdPriceRange,
  formatPriceDisplay,
  normalizePricingRows,
  servicePricesUpdateSchema,
  suggestedDepositArs,
  type ServicePricingMap,
} from "./pricing";

describe("pricing domain", () => {
  it("formats ARS numbers with es-AR thousands dots", () => {
    expect(formatArsNumber(30000)).toBe("30.000");
    expect(formatArsNumber(125000)).toBe("125.000");
    expect(formatArsNumber(950)).toBe("950");
  });

  it("computes 50% suggested deposit", () => {
    expect(suggestedDepositArs(30000)).toBe(15000);
    expect(suggestedDepositArs(45000)).toBe(22500);
    expect(suggestedDepositArs(0)).toBe(0);
  });

  it("formats fixed, range and from display modes in ARS style", () => {
    expect(
      formatPriceDisplay({
        displayMode: "fixed",
        minPriceArs: 30000,
        maxPriceArs: null,
      }),
    ).toEqual({
      prefix: null,
      currency: "ARS",
      amount: "30.000",
      fullText: "ARS 30.000",
    });

    expect(
      formatPriceDisplay({
        displayMode: "range",
        minPriceArs: 30000,
        maxPriceArs: 40000,
      }),
    ).toEqual({
      prefix: null,
      currency: "ARS",
      amount: "30.000–40.000",
      fullText: "ARS 30.000–40.000",
    });

    expect(
      formatPriceDisplay({
        displayMode: "from",
        minPriceArs: 30000,
        maxPriceArs: null,
      }),
    ).toEqual({
      prefix: "Desde",
      currency: "ARS",
      amount: "30.000",
      fullText: "Desde ARS 30.000",
    });
  });

  it("builds JSON-LD priceRange for bounded and open-ended pricing", () => {
    expect(formatJsonLdPriceRange(DEFAULT_SERVICE_PRICING)).toBe(
      "ARS 30.000–70.000",
    );

    const withFrom: ServicePricingMap = {
      ...DEFAULT_SERVICE_PRICING,
      grande: {
        sizeBucket: "grande",
        displayMode: "from",
        minPriceArs: 65000,
        maxPriceArs: null,
        depositArs: 32500,
      },
    };
    expect(formatJsonLdPriceRange(withFrom)).toBe("Desde ARS 30.000");
  });

  it("mentions 50% in depositRuleText only when every size matches 50%", () => {
    expect(formatDepositRuleText(DEFAULT_SERVICE_PRICING)).toContain(
      "el 50% del monto según el tamaño",
    );

    const customDeposit: ServicePricingMap = {
      ...DEFAULT_SERVICE_PRICING,
      pequeno: { ...DEFAULT_SERVICE_PRICING.pequeno, depositArs: 18000 },
    };
    const text = formatDepositRuleText(customDeposit);
    expect(text).not.toContain("el 50%");
    expect(text).toContain("Pequeño ARS 18.000");
  });

  it("validates payload constraints for fixed, range and from", () => {
    const valid = servicePricesUpdateSchema.safeParse([
      {
        sizeBucket: "pequeno",
        displayMode: "fixed",
        minPriceArs: 32000,
        maxPriceArs: null,
        depositArs: 16000,
      },
      {
        sizeBucket: "mediano",
        displayMode: "range",
        minPriceArs: 42000,
        maxPriceArs: 52000,
        depositArs: 21000,
      },
      {
        sizeBucket: "grande",
        displayMode: "from",
        minPriceArs: 65000,
        maxPriceArs: null,
        depositArs: 32500,
      },
    ]);
    expect(valid.success).toBe(true);

    const invalidRange = servicePricesUpdateSchema.safeParse([
      {
        sizeBucket: "pequeno",
        displayMode: "range",
        minPriceArs: 40000,
        maxPriceArs: 35000,
        depositArs: 20000,
      },
      DEFAULT_SERVICE_PRICING.mediano,
      DEFAULT_SERVICE_PRICING.grande,
    ]);
    expect(invalidRange.success).toBe(false);

    const fixedWithMax = servicePricesUpdateSchema.safeParse([
      {
        sizeBucket: "pequeno",
        displayMode: "fixed",
        minPriceArs: 30000,
        maxPriceArs: 40000,
        depositArs: 15000,
      },
      DEFAULT_SERVICE_PRICING.mediano,
      DEFAULT_SERVICE_PRICING.grande,
    ]);
    expect(fixedWithMax.success).toBe(false);
  });

  it("normalizes DB rows and falls back to defaults for missing/corrupt rows", () => {
    const normalized = normalizePricingRows([
      {
        size_bucket: "pequeno",
        display_mode: "from",
        min_price_ars: 35000,
        max_price_ars: null,
        deposit_ars: 17500,
      },
      {
        size_bucket: "mediano",
        display_mode: "range",
        min_price_ars: 50000,
        max_price_ars: 40000, // invalid -> ignored, falls back to default
        deposit_ars: 25000,
      },
    ]);
    expect(normalized.pequeno).toEqual({
      sizeBucket: "pequeno",
      displayMode: "from",
      minPriceArs: 35000,
      maxPriceArs: null,
      depositArs: 17500,
    });
    expect(normalized.mediano).toEqual(DEFAULT_SERVICE_PRICING.mediano);
    expect(normalized.grande).toEqual(DEFAULT_SERVICE_PRICING.grande);
  });
});
