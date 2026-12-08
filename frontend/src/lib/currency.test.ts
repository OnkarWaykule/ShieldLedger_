import { describe, expect, it } from "vitest";
import { formatINR, formatSignedINR } from "./currency";

describe("INR currency formatting", () => {
  it("formats Indian digit grouping with two decimal places", () => {
    expect(formatINR(1245680.5)).toBe("₹12,45,680.50");
    expect(formatINR("9839.64")).toBe("₹9,839.64");
    expect(formatINR(null)).toBe("₹0.00");
  });

  it("formats signed Income and Expense strings", () => {
    expect(formatSignedINR(5200, "Income")).toBe("+₹5,200.00");
    expect(formatSignedINR(150.5, "Expense")).toBe("-₹150.50");
  });
});
