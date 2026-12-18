import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PricingManager } from "./PricingManager";
import { DEFAULT_SERVICE_PRICING } from "@/lib/domain/pricing";

const saveServicePricesMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/admin/(app)/precios/actions", () => ({
  saveServicePrices: (...args: unknown[]) => saveServicePricesMock(...args),
}));

describe("PricingManager", () => {
  it("switches modes, updates live preview, applies 50% deposit and submits", async () => {
    saveServicePricesMock.mockResolvedValue({ ok: true });
    const user = userEvent.setup();

    render(<PricingManager initial={DEFAULT_SERVICE_PRICING} />);

    const smallCard = screen.getByRole("region", { name: /pequeño/i });
    expect(
      within(smallCard).getByText("ARS 30.000–40.000"),
    ).toBeInTheDocument();

    // Switch Pequeño to "Desde"
    await user.click(within(smallCard).getByRole("button", { name: "Desde" }));
    expect(within(smallCard).getByText("Desde ARS 30.000")).toBeInTheDocument();
    expect(
      within(smallCard).queryByLabelText(/precio máximo/i),
    ).not.toBeInTheDocument();

    // Change price to 36000 and apply suggested 50% deposit (18000)
    const minInput = within(smallCard).getByLabelText(/precio desde/i);
    await user.clear(minInput);
    await user.type(minInput, "36000");
    expect(within(smallCard).getByText("Desde ARS 36.000")).toBeInTheDocument();

    await user.click(
      within(smallCard).getByRole("button", {
        name: /usar 50% \(ars 18\.000\)/i,
      }),
    );
    expect(within(smallCard).getByLabelText(/seña para reservar/i)).toHaveValue(
      "18000",
    );

    // Switch Mediano to "Precio fijo"
    const mediumCard = screen.getByRole("region", { name: /mediano/i });
    await user.click(
      within(mediumCard).getByRole("button", { name: "Precio fijo" }),
    );
    expect(within(mediumCard).getByText("ARS 40.000")).toBeInTheDocument();

    // Save
    await user.click(screen.getByRole("button", { name: /guardar precios/i }));

    expect(saveServicePricesMock).toHaveBeenCalledWith([
      {
        sizeBucket: "pequeno",
        displayMode: "from",
        minPriceArs: 36000,
        maxPriceArs: null,
        depositArs: 18000,
      },
      {
        sizeBucket: "mediano",
        displayMode: "fixed",
        minPriceArs: 40000,
        maxPriceArs: null,
        depositArs: 20000,
      },
      {
        sizeBucket: "grande",
        displayMode: "range",
        minPriceArs: 60000,
        maxPriceArs: 70000,
        depositArs: 30000,
      },
    ]);
    expect(
      await screen.findByText(/precios y señas guardados/i),
    ).toBeInTheDocument();
  });

  it("blocks invalid range where max <= min without calling server action", async () => {
    saveServicePricesMock.mockClear();
    const user = userEvent.setup();

    render(<PricingManager initial={DEFAULT_SERVICE_PRICING} />);

    const smallCard = screen.getByRole("region", { name: /pequeño/i });
    const maxInput = within(smallCard).getByLabelText(/precio máximo/i);
    await user.clear(maxInput);
    await user.type(maxInput, "25000");

    await user.click(screen.getByRole("button", { name: /guardar precios/i }));

    expect(saveServicePricesMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/el precio máximo debe ser mayor al mínimo/i),
    ).toBeInTheDocument();
  });
});
