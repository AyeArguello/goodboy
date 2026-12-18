import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createTestAdminClient, serviceClient } from "./helpers";

interface PriceRow {
  size_bucket: string;
  display_mode: string;
  min_price_ars: number;
  max_price_ars: number | null;
  deposit_ars: number;
}

let snapshot: PriceRow[] = [];

beforeAll(async () => {
  const { data, error } = await serviceClient()
    .from("service_prices")
    .select(
      "size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars",
    );
  expect(error).toBeNull();
  snapshot = (data ?? []) as PriceRow[];
});

afterAll(async () => {
  if (snapshot.length === 3) {
    const admin = await createTestAdminClient();
    await admin.rpc("admin_update_service_prices", { p_items: snapshot });
  }
});

describe("service_prices", () => {
  it("is publicly readable by anon but not directly writable", async () => {
    const anon = anonClient();

    const read = await anon
      .from("service_prices")
      .select(
        "size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars",
      );
    expect(read.error).toBeNull();
    expect(read.data).toHaveLength(3);

    const write = await anon
      .from("service_prices")
      .update({ min_price_ars: 1 })
      .eq("size_bucket", "pequeno");
    expect(write.error).not.toBeNull();
    expect(write.error?.code).toBe("42501");

    const rpcAsAnon = await anon.rpc("admin_update_service_prices", {
      p_items: snapshot,
    });
    expect(rpcAsAnon.error?.code).toBe("42501");
  });

  it("lets an admin update fixed, range and from modes and syncs deposit_amount_for", async () => {
    const admin = await createTestAdminClient();

    const updated = [
      {
        size_bucket: "pequeno",
        display_mode: "fixed",
        min_price_ars: 32000,
        max_price_ars: null,
        deposit_ars: 16000,
      },
      {
        size_bucket: "mediano",
        display_mode: "range",
        min_price_ars: 42000,
        max_price_ars: 52000,
        deposit_ars: 22000, // custom manual deposit (not 50%)
      },
      {
        size_bucket: "grande",
        display_mode: "from",
        min_price_ars: 65000,
        max_price_ars: null,
        deposit_ars: 32500,
      },
    ];

    const res = await admin.rpc("admin_update_service_prices", {
      p_items: updated,
    });
    expect(res.error, JSON.stringify(res.error)).toBeNull();

    const read = await anonClient()
      .from("service_prices")
      .select(
        "size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars",
      )
      .order("size_bucket");
    expect(read.error).toBeNull();
    expect(read.data).toEqual([
      {
        size_bucket: "pequeno",
        display_mode: "fixed",
        min_price_ars: 32000,
        max_price_ars: null,
        deposit_ars: 16000,
      },
      {
        size_bucket: "mediano",
        display_mode: "range",
        min_price_ars: 42000,
        max_price_ars: 52000,
        deposit_ars: 22000,
      },
      {
        size_bucket: "grande",
        display_mode: "from",
        min_price_ars: 65000,
        max_price_ars: null,
        deposit_ars: 32500,
      },
    ]);

    // Verify business_settings.deposit_amounts_ars and deposit_amount_for() synced.
    // (business_settings has admin-only RLS, so deposit_amount_for reads it under
    // admin / SECURITY DEFINER callers.)
    const depMediano = await admin.rpc("deposit_amount_for", {
      p_size: "mediano",
    });
    expect(depMediano.error).toBeNull();
    expect(Number(depMediano.data)).toBe(22000);

    const depGrande = await admin.rpc("deposit_amount_for", {
      p_size: "grande",
    });
    expect(depGrande.error).toBeNull();
    expect(Number(depGrande.data)).toBe(32500);
  });

  it("rejects invalid range where max <= min", async () => {
    const admin = await createTestAdminClient();
    const res = await admin.rpc("admin_update_service_prices", {
      p_items: [
        {
          size_bucket: "pequeno",
          display_mode: "range",
          min_price_ars: 40000,
          max_price_ars: 30000,
          deposit_ars: 20000,
        },
        {
          size_bucket: "mediano",
          display_mode: "fixed",
          min_price_ars: 45000,
          max_price_ars: null,
          deposit_ars: 22500,
        },
        {
          size_bucket: "grande",
          display_mode: "from",
          min_price_ars: 60000,
          max_price_ars: null,
          deposit_ars: 30000,
        },
      ],
    });
    expect(res.error?.message).toContain("INVALID_PRICE_RANGE");
  });
});
