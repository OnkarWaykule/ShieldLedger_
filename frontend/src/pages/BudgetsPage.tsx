import React, { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import { Reveal } from "../components/motion/Reveal";
import { StaggerGrid, StaggerItem } from "../components/motion/StaggerGrid";
import { Badge } from "../components/ui/Badge";
import { BudgetProgressBar } from "../components/ui/BudgetProgressBar";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { formatINR } from "../lib/currency";
import type { BudgetProgress, Category } from "../types/api";

export function BudgetsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<BudgetProgress[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [limit, setLimit] = useState("5000.00");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [cats, prog] = await Promise.all([
      apiRequest<Category[]>("/categories"),
      apiRequest<BudgetProgress[]>(`/budgets/progress?period_month=${month}-01`),
    ]);
    const expCats = cats.filter((c) => c.kind === "Expense");
    setCategories(expCats);
    setBudgets(prog);
    if (!categoryId && expCats.length > 0) {
      setCategoryId(expCats[0].id);
    }
  }, [month, categoryId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiRequest(`/budgets/${categoryId}`, {
        method: "PUT",
        body: JSON.stringify({
          period_month: `${month}-01`,
          monthly_limit: limit,
        }),
      });
      setMessage("Budget saved.");
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Failed to save budget.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Budget Manager</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Configure monthly INR spending limits by expense category and monitor utilization.
          </p>
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
        />
      </div>

      <Reveal>
        <Card>
          <CardHeader>
            <CardTitle>Set Monthly Category Limit</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="grid sm:grid-cols-3 gap-4 items-end">
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Expense Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <Input
                label="Monthly Limit (₹ INR)"
                type="number"
                step="100"
                min="0"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                required
              />
              <Button type="submit">Save Budget</Button>
            </form>
            {message && <p className="mt-3 text-sm text-gold">{message}</p>}
          </CardContent>
        </Card>
      </Reveal>

      {budgets.length === 0 ? (
        <Card>
          <CardContent className="text-sm text-ink-muted">
            No budgets set for {month}. Use the form above to add one.
          </CardContent>
        </Card>
      ) : (
        <StaggerGrid className="grid sm:grid-cols-2 gap-4">
          {budgets.map((b) => (
            <StaggerItem key={b.category_id}>
              <Card>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">{b.category_name}</span>
                    <Badge
                      tone={
                        b.status === "exceeded"
                          ? "danger"
                          : b.status === "warning"
                            ? "warning"
                            : "success"
                      }
                    >
                      {b.utilization_pct}% used
                    </Badge>
                  </div>
                  <BudgetProgressBar percentage={b.utilization_pct} status={b.status} />
                  <div className="flex justify-between text-xs text-ink-secondary financial-num">
                    <span>Spent: {formatINR(b.spent)}</span>
                    <span>Remaining: {formatINR(b.remaining)}</span>
                    <span>Limit: {formatINR(b.monthly_limit)}</span>
                  </div>
                </CardContent>
              </Card>
            </StaggerItem>
          ))}
        </StaggerGrid>
      )}
    </div>
  );
}
