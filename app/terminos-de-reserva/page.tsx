import type { Metadata } from "next";
import { TermsContent } from "@/components/legal/TermsContent";
import { getPublicPricing } from "@/lib/data/pricing";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Términos de reserva",
  // TODO(assumptions.md #2): quitar noindex cuando el texto legal deje de ser [PENDIENTE].
  robots: { index: false, follow: true },
};

export default async function TerminosDeReservaPage() {
  const pricing = await getPublicPricing();
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-5 py-14">
      <h1 className="font-heading m-0 text-3xl font-bold">
        Términos de reserva
      </h1>
      <TermsContent pricing={pricing} />
    </main>
  );
}
