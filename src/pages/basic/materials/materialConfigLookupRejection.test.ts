import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiV1MaterialByCode: vi.fn(),
  getApiV1MoldByCode: vi.fn(),
}));

vi.mock("@/api/generated/sdk.gen", () => mocks);

import { logger } from "@/utils/logger";
import { getItemFormConfig } from "@/pages/purchase/orders/PurchaseOrderConfig";

const loggerWarn = vi.spyOn(logger, "warn");

describe("best-effort lookup rejection boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an observable handled result for a material goods-code rejection", async () => {
    mocks.getApiV1MaterialByCode.mockRejectedValueOnce(new Error("backend detail must stay private"));
    const setValue = vi.fn();
    const goodsCodeField = getItemFormConfig().find((field: any) => field.name === "goodsCode");

    const result = await goodsCodeField.onChange(
      "OX-SR-0.1-R",
      { values: { purchaseOrderType: "Material" } },
      setValue,
    );

    expect(result).toEqual({ status: "lookup-failed" });
    expect(loggerWarn).toHaveBeenCalledWith("purchase-order.goods-code.material-lookup.failed");
  });

  it("returns an observable handled result for a mold goods-code rejection", async () => {
    mocks.getApiV1MoldByCode.mockRejectedValueOnce(new Error("backend detail must stay private"));
    const setValue = vi.fn();
    const goodsCodeField = getItemFormConfig().find((field: any) => field.name === "goodsCode");

    const result = await goodsCodeField.onChange(
      "MOLD-001",
      { values: { purchaseOrderType: "Mold" } },
      setValue,
    );

    expect(result).toEqual({ status: "lookup-failed" });
    expect(loggerWarn).toHaveBeenCalledWith("purchase-order.goods-code.mold-lookup.failed");
  });
});
