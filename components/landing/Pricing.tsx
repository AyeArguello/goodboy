import { Reveal } from "@/components/motion/Reveal";
import { SIZE_EXAMPLES, SIZE_LABELS } from "@/lib/domain/appointment";
import {
  DEFAULT_SERVICE_PRICING,
  SERVICE_PRICE_SIZES,
  formatPriceDisplay,
  type ServicePricingMap,
} from "@/lib/domain/pricing";

function InfoIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#684E7A"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v6M12 7.5v.5" />
    </svg>
  );
}

export function Pricing({
  pricing = DEFAULT_SERVICE_PRICING,
}: {
  pricing?: ServicePricingMap;
}) {
  return (
    <section
      id="precios"
      className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-14 sm:px-8 md:py-24"
    >
      <div className="flex max-w-xl flex-col gap-3">
        <p className="font-heading text-purple m-0 text-sm font-semibold tracking-[0.14em] uppercase">
          Precios orientativos
        </p>
        <h2 className="font-heading text-charcoal m-0 text-[clamp(28px,3.4vw,44px)] leading-tight font-bold tracking-tight">
          Según el tamaño de tu perro
        </h2>
      </div>
      <div className="border-charcoal grid grid-cols-1 border-t-[1.5px] sm:grid-cols-3">
        {SERVICE_PRICE_SIZES.map((size, index) => {
          const display = formatPriceDisplay(pricing[size]);
          return (
            <Reveal key={size} delay={index * 0.08} className="h-full">
              <div className="border-lavender-100 flex h-full flex-col gap-2 border-b py-7 pr-6">
                <span className="font-heading text-purple text-sm font-semibold tracking-[0.06em] uppercase">
                  {SIZE_LABELS[size]}
                </span>
                <span className="font-heading flex flex-wrap items-baseline gap-2 leading-tight font-bold tabular-nums">
                  {display.prefix ? (
                    <span className="text-ink-soft text-base font-semibold">
                      {display.prefix}
                    </span>
                  ) : null}
                  <span className="text-ink-soft text-base font-semibold">
                    {display.currency}
                  </span>
                  <span className="text-[clamp(28px,3vw,36px)]">
                    {display.amount}
                  </span>
                </span>
                <span className="text-ink-soft text-[15px]">
                  Ej.: {SIZE_EXAMPLES[size]}
                </span>
              </div>
            </Reveal>
          );
        })}
      </div>
      <div
        role="note"
        className="border-charcoal grid grid-cols-[auto_1fr] items-start gap-4 rounded-xl border-[1.5px] bg-white p-6"
      >
        <InfoIcon />
        <div className="flex flex-col gap-1.5">
          <strong className="font-heading text-lg font-bold">
            El precio final se confirma al recibir a tu perro
          </strong>
          <p className="text-charcoal m-0 text-[17px] text-pretty">
            Lo definimos al evaluarlo según su tamaño real, el estado del pelo y
            el trabajo necesario. El traslado se cobra aparte.
          </p>
        </div>
      </div>
    </section>
  );
}
