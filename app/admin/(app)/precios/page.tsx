import { PricingManager } from "@/components/admin/PricingManager";
import { getPublicPricing } from "@/lib/data/pricing";

export const dynamic = "force-dynamic";

export default async function PreciosAdminPage() {
  const pricing = await getPublicPricing();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-heading m-0 text-xl font-bold">
          Precios orientativos
        </h1>
        <span className="text-ink-soft text-sm">
          Elegí para cada tamaño si se muestra un precio fijo, un rango o un
          precio desde, y ajustá la seña correspondiente.
        </span>
      </div>
      <PricingManager initial={pricing} />
    </div>
  );
}
