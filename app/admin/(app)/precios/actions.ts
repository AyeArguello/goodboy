"use server";

import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/data/admin";
import { getServerSupabaseClient } from "@/lib/supabase/server";
import {
  servicePricesUpdateSchema,
  type ServicePriceItem,
} from "@/lib/domain/pricing";

export type PricingActionResult = { ok: true } | { ok: false; error: string };

function friendly(message: string): string {
  if (message.includes("NOT_AUTHORIZED")) {
    return "Tu sesión venció. Volvé a iniciar sesión.";
  }
  if (message.includes("INVALID_PRICE_RANGE")) {
    return "En los precios por rango, el máximo tiene que ser mayor al mínimo.";
  }
  if (
    message.includes("INVALID_PRICE_AMOUNT") ||
    message.includes("INVALID_DEPOSIT_AMOUNT")
  ) {
    return "Todos los montos deben ser mayores a 0.";
  }
  if (
    message.includes("INVALID_PRICES_PAYLOAD") ||
    message.includes("DUPLICATE_SIZE_BUCKET")
  ) {
    return "Revisá los datos ingresados para los tres tamaños.";
  }
  return "No se pudieron guardar los precios. Probá de nuevo.";
}

function revalidatePricing() {
  revalidatePath("/");
  revalidatePath("/turnos");
  revalidatePath("/privacidad");
  revalidatePath("/terminos-de-reserva");
  revalidatePath("/admin/precios");
}

export async function saveServicePrices(
  items: ServicePriceItem[],
): Promise<PricingActionResult> {
  if (!(await getAdminSession())) {
    return { ok: false, error: friendly("NOT_AUTHORIZED") };
  }

  const parsed = servicePricesUpdateSchema.safeParse(items);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return {
      ok: false,
      error: firstIssue ?? "Revisá los precios ingresados.",
    };
  }

  const payload = parsed.data.map((item) => ({
    size_bucket: item.sizeBucket,
    display_mode: item.displayMode,
    min_price_ars: item.minPriceArs,
    max_price_ars: item.displayMode === "range" ? item.maxPriceArs : null,
    deposit_ars: item.depositArs,
  }));

  const supabase = await getServerSupabaseClient();
  const { error } = await supabase.rpc("admin_update_service_prices", {
    p_items: payload,
  });

  if (error) {
    return { ok: false, error: friendly(error.message) };
  }

  revalidatePricing();
  return { ok: true };
}
