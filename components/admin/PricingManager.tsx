"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import {
  SIZE_EXAMPLES,
  SIZE_LABELS,
  type SizeBucket,
} from "@/lib/domain/appointment";
import {
  PRICE_DISPLAY_MODES,
  PRICE_DISPLAY_MODE_LABELS,
  SERVICE_PRICE_SIZES,
  formatArsNumber,
  formatPriceDisplay,
  servicePricesUpdateSchema,
  suggestedDepositArs,
  type PriceDisplayMode,
  type ServicePriceItem,
  type ServicePricingMap,
} from "@/lib/domain/pricing";
import { saveServicePrices } from "@/app/admin/(app)/precios/actions";

interface DraftItem {
  displayMode: PriceDisplayMode;
  minPrice: string;
  maxPrice: string;
  deposit: string;
}

type DraftMap = Record<SizeBucket, DraftItem>;

function toDraftMap(pricing: ServicePricingMap): DraftMap {
  return {
    pequeno: toDraft(pricing.pequeno),
    mediano: toDraft(pricing.mediano),
    grande: toDraft(pricing.grande),
  };
}

function toDraft(item: ServicePriceItem): DraftItem {
  return {
    displayMode: item.displayMode,
    minPrice: String(item.minPriceArs),
    maxPrice: item.maxPriceArs !== null ? String(item.maxPriceArs) : "",
    deposit: String(item.depositArs),
  };
}

function parseArsInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return Number.NaN;
  return Number.parseInt(digits, 10);
}

function parseDigitsOnly(raw: string): string {
  return raw.replace(/[^\d]/g, "");
}

export function PricingManager({ initial }: { initial: ServicePricingMap }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState<DraftMap>(() => toDraftMap(initial));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  function updateSize(size: SizeBucket, patch: Partial<DraftItem>) {
    setFeedback(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[`${size}.minPriceArs`];
      delete next[`${size}.maxPriceArs`];
      delete next[`${size}.depositArs`];
      return next;
    });
    setDrafts((prev) => ({
      ...prev,
      [size]: { ...prev[size], ...patch },
    }));
  }

  function changeMode(size: SizeBucket, mode: PriceDisplayMode) {
    const current = drafts[size];
    const minVal = parseArsInput(current.minPrice);
    let maxPrice = current.maxPrice;
    if (
      mode === "range" &&
      !maxPrice &&
      Number.isFinite(minVal) &&
      minVal > 0
    ) {
      maxPrice = String(minVal + 10000);
    }
    if (mode !== "range") {
      maxPrice = "";
    }
    updateSize(size, { displayMode: mode, maxPrice });
  }

  function applySuggestedDeposit(size: SizeBucket) {
    const minVal = parseArsInput(drafts[size].minPrice);
    const suggested = suggestedDepositArs(minVal);
    if (suggested > 0) {
      updateSize(size, { deposit: String(suggested) });
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const payload: ServicePriceItem[] = SERVICE_PRICE_SIZES.map((size) => {
      const d = drafts[size];
      return {
        sizeBucket: size,
        displayMode: d.displayMode,
        minPriceArs: parseArsInput(d.minPrice),
        maxPriceArs:
          d.displayMode === "range" ? parseArsInput(d.maxPrice) : null,
        depositArs: parseArsInput(d.deposit),
      };
    });

    const parsed = servicePricesUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const idx = issue.path[0];
        const field = issue.path[1];
        if (typeof idx === "number" && typeof field === "string") {
          const size = SERVICE_PRICE_SIZES[idx];
          if (size && !nextErrors[`${size}.${field}`]) {
            nextErrors[`${size}.${field}`] = issue.message;
          }
        }
      }
      setFieldErrors(nextErrors);
      setFeedback({
        kind: "error",
        text: "Revisá los montos marcados antes de guardar.",
      });
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const result = await saveServicePrices(parsed.data);
      if (result.ok) {
        setFeedback({
          kind: "ok",
          text: "Precios y señas guardados. Ya se reflejan en la web.",
        });
        router.refresh();
      } else {
        setFeedback({ kind: "error", text: result.error });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-4">
        {SERVICE_PRICE_SIZES.map((size) => {
          const d = drafts[size];
          const minVal = parseArsInput(d.minPrice);
          const maxVal = parseArsInput(d.maxPrice);
          const depositVal = parseArsInput(d.deposit);
          const suggested = suggestedDepositArs(minVal);
          const previewReady =
            Number.isFinite(minVal) &&
            minVal > 0 &&
            (d.displayMode !== "range" ||
              (Number.isFinite(maxVal) && maxVal > minVal));

          const preview = previewReady
            ? formatPriceDisplay({
                displayMode: d.displayMode,
                minPriceArs: minVal,
                maxPriceArs: d.displayMode === "range" ? maxVal : null,
              })
            : null;

          const minLabel =
            d.displayMode === "fixed"
              ? "Precio fijo (ARS)"
              : d.displayMode === "from"
                ? "Precio desde (ARS)"
                : "Precio mínimo (ARS)";

          return (
            <section
              key={size}
              aria-labelledby={`price-heading-${size}`}
              className="border-lavender-100 flex flex-col gap-4 rounded-xl border bg-white p-4.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2
                    id={`price-heading-${size}`}
                    className="font-heading text-purple m-0 text-base font-bold tracking-[0.04em] uppercase"
                  >
                    {SIZE_LABELS[size]}
                  </h2>
                  <span className="text-ink-soft text-sm">
                    Ej.: {SIZE_EXAMPLES[size]}
                  </span>
                </div>

                {preview ? (
                  <div className="bg-lavender-100/60 flex flex-col items-end rounded-lg px-3 py-1.5">
                    <span className="text-ink-soft text-[11px] font-semibold tracking-wider uppercase">
                      Vista previa en la web
                    </span>
                    <span className="font-heading text-charcoal text-base font-bold tabular-nums">
                      {preview.fullText}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-heading text-[15px] font-semibold">
                  Tipo de precio
                </span>
                <div
                  role="group"
                  aria-label={`Tipo de precio para tamaño ${SIZE_LABELS[size]}`}
                  className="grid grid-cols-3 gap-2"
                >
                  {PRICE_DISPLAY_MODES.map((mode) => {
                    const active = d.displayMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        disabled={isPending}
                        onClick={() => changeMode(size, mode)}
                        className={`font-heading min-h-11 cursor-pointer rounded-lg border-[1.5px] px-3 text-sm font-semibold transition-colors ${
                          active
                            ? "border-charcoal bg-lavender text-charcoal"
                            : "border-lavender-100 text-ink-soft hover:border-lavender bg-white"
                        }`}
                      >
                        {PRICE_DISPLAY_MODE_LABELS[mode]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField
                  label={minLabel}
                  inputMode="numeric"
                  value={d.minPrice}
                  onChange={(e) =>
                    updateSize(size, {
                      minPrice: parseDigitsOnly(e.target.value),
                    })
                  }
                  disabled={isPending}
                  error={fieldErrors[`${size}.minPriceArs`]}
                  hint="Solo números, sin puntos ni signo $"
                />

                {d.displayMode === "range" ? (
                  <TextField
                    label="Precio máximo (ARS)"
                    inputMode="numeric"
                    value={d.maxPrice}
                    onChange={(e) =>
                      updateSize(size, {
                        maxPrice: parseDigitsOnly(e.target.value),
                      })
                    }
                    disabled={isPending}
                    error={fieldErrors[`${size}.maxPriceArs`]}
                    hint="Debe ser mayor al mínimo"
                  />
                ) : null}
              </div>

              <div className="border-lavender-100 flex flex-col gap-2 border-t pt-3">
                <div className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-[1fr_auto]">
                  <TextField
                    label="Seña para reservar (ARS)"
                    inputMode="numeric"
                    value={d.deposit}
                    onChange={(e) =>
                      updateSize(size, {
                        deposit: parseDigitsOnly(e.target.value),
                      })
                    }
                    disabled={isPending}
                    error={fieldErrors[`${size}.depositArs`]}
                    hint={
                      suggested > 0
                        ? Number.isFinite(depositVal) &&
                          depositVal === suggested
                          ? "Coincide con el 50% sugerido."
                          : `50% sugerido: ARS ${formatArsNumber(suggested)}.`
                        : "Monto que se pide al aprobar un turno."
                    }
                  />
                  {suggested > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={
                        isPending ||
                        (Number.isFinite(depositVal) &&
                          depositVal === suggested)
                      }
                      onClick={() => applySuggestedDeposit(size)}
                    >
                      Usar 50% (ARS {formatArsNumber(suggested)})
                    </Button>
                  ) : null}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <div aria-live="polite">
        {feedback ? (
          <Alert variant={feedback.kind === "error" ? "error" : "info"}>
            {feedback.text}
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={isPending} loadingText="Guardando…">
          Guardar precios
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={isPending}
          onClick={() => {
            setDrafts(toDraftMap(initial));
            setFieldErrors({});
            setFeedback(null);
          }}
        >
          Descartar cambios
        </Button>
      </div>
    </form>
  );
}
