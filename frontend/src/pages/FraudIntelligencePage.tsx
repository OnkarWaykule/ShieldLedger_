import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, ShieldAlert } from "lucide-react";
import { ApiError, apiRequest } from "../api/client";
import { Reveal } from "../components/motion/Reveal";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { MetricCard } from "../components/ui/MetricCard";
import { useAuth } from "../context/AuthContext";
import { formatINR } from "../lib/currency";
import type { FraudBatchResponse, FraudPrediction, PaymentMethod } from "../types/api";

const TX_TYPES: PaymentMethod[] = ["CASH_OUT", "TRANSFER", "PAYMENT", "CASH_IN", "DEBIT"];

const PRESETS: Record<
  string,
  {
    type: PaymentMethod;
    amount: string;
    oldbalanceOrg: string;
    newbalanceOrig: string;
    oldbalanceDest: string;
    newbalanceDest: string;
  }
> = {
  Custom: {
    type: "CASH_OUT",
    amount: "1000",
    oldbalanceOrg: "10000",
    newbalanceOrig: "9000",
    oldbalanceDest: "0",
    newbalanceDest: "0",
  },
  "Legitimate Payment": {
    type: "PAYMENT",
    amount: "9839.64",
    oldbalanceOrg: "170136",
    newbalanceOrig: "160296.36",
    oldbalanceDest: "0",
    newbalanceDest: "0",
  },
  "Suspicious Transfer (Account Drain)": {
    type: "TRANSFER",
    amount: "181000",
    oldbalanceOrg: "181000",
    newbalanceOrig: "0",
    oldbalanceDest: "0",
    newbalanceDest: "0",
  },
};

export function FraudIntelligencePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"single" | "batch">("single");
  const [threshold, setThreshold] = useState(
    user?.profile?.default_fraud_threshold ?? "0.50",
  );
  const [txType, setTxType] = useState<PaymentMethod>("CASH_OUT");
  const [amount, setAmount] = useState("1000");
  const [oldOrg, setOldOrg] = useState("10000");
  const [newOrg, setNewOrg] = useState("9000");
  const [oldDest, setOldDest] = useState("0");
  const [newDest, setNewDest] = useState("0");

  const [result, setResult] = useState<FraudPrediction | null>(null);
  const [batchResult, setBatchResult] = useState<FraudBatchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const applyPreset = (name: string) => {
    const p = PRESETS[name];
    if (!p) return;
    setTxType(p.type);
    setAmount(p.amount);
    setOldOrg(p.oldbalanceOrg);
    setNewOrg(p.newbalanceOrig);
    setOldDest(p.oldbalanceDest);
    setNewDest(p.newbalanceDest);
  };

  const handleScoreSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<FraudPrediction>("/fraud/score", {
        method: "POST",
        body: JSON.stringify({
          type: txType,
          amount: Number(amount),
          oldbalanceOrg: Number(oldOrg),
          newbalanceOrig: Number(newOrg),
          oldbalanceDest: Number(oldDest),
          newbalanceDest: Number(newDest),
          threshold: Number(threshold),
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to score transaction.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSubmitting(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("threshold", threshold);
    try {
      const res = await apiRequest<FraudBatchResponse>("/fraud/batch", {
        method: "POST",
        body: fd,
      });
      setBatchResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Batch scoring failed.");
    } finally {
      setSubmitting(false);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Fraud Intelligence</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Score 6-field financial transactions with the preserved ML pipeline and inspect derived risk signals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={tab === "single" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setTab("single")}
          >
            Single Transaction
          </Button>
          <Button
            variant={tab === "batch" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setTab("batch")}
          >
            Batch CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-btn bg-semantic-danger/15 border border-semantic-danger/40 px-4 py-2.5 text-sm text-semantic-danger">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ink-muted">Presets:</span>
            {Object.keys(PRESETS).map((name) => (
              <Button
                key={name}
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => applyPreset(name)}
              >
                {name}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-ink-secondary financial-num">
              Alert Threshold: {(Number(threshold) * 100).toFixed(0)}%
            </label>
            <input
              type="range"
              min="0.05"
              max="0.95"
              step="0.05"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="accent-gold"
            />
          </div>
        </CardContent>
      </Card>

      {tab === "single" ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <Reveal>
            <Card>
              <CardHeader>
                <CardTitle>Transaction Inputs (6 Required Fields)</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleScoreSingle} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-[0.875rem] font-medium text-ink-secondary">
                        Transaction Type
                      </label>
                      <select
                        value={txType}
                        onChange={(e) => setTxType(e.target.value as PaymentMethod)}
                        className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                      >
                        {TX_TYPES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <Input
                      label="Amount (₹ INR)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Sender Old Balance (₹ INR)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={oldOrg}
                      onChange={(e) => setOldOrg(e.target.value)}
                      required
                    />
                    <Input
                      label="Sender New Balance (₹ INR)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={newOrg}
                      onChange={(e) => setNewOrg(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Receiver Old Balance (₹ INR)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={oldDest}
                      onChange={(e) => setOldDest(e.target.value)}
                      required
                    />
                    <Input
                      label="Receiver New Balance (₹ INR)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={newDest}
                      onChange={(e) => setNewDest(e.target.value)}
                      required
                    />
                  </div>

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? "Scoring..." : "Predict Fraud Risk"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </Reveal>

          <Reveal delay={0.08}>
            <Card>
              <CardHeader>
                <CardTitle>Risk Assessment & Derived Signals</CardTitle>
                {result && <Badge tone="gold">{result.model_version}</Badge>}
              </CardHeader>
              <CardContent className="space-y-4">
                {!result ? (
                  <p className="text-sm text-ink-muted">
                    Submit a transaction on the left to inspect its ML probability and derived signals.
                  </p>
                ) : (
                  <>
                    <div
                      className={`rounded-btn border p-4 flex items-start gap-3 transition-colors duration-300 ${
                        result.is_flagged
                          ? "bg-semantic-danger/10 border-semantic-danger/40 text-semantic-danger"
                          : "bg-semantic-success/10 border-semantic-success/40 text-semantic-success"
                      }`}
                    >
                      {result.is_flagged ? (
                        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">
                          {result.is_flagged ? "Flagged as High Risk" : "Below Alert Threshold"}
                        </p>
                        <p className="text-xs mt-0.5 text-ink-secondary financial-num">
                          Fraud Probability: {(Number(result.fraud_prob) * 100).toFixed(2)}% (Threshold:{" "}
                          {(Number(result.threshold_used) * 100).toFixed(0)}%)
                        </p>
                      </div>
                    </div>

                    {result.warnings_json.length > 0 && (
                      <div className="rounded-btn border border-semantic-warning/40 bg-semantic-warning/10 p-3 space-y-1 text-xs text-semantic-warning">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Deterministic Balance Warnings</span>
                        </div>
                        {result.warnings_json.map((w, i) => (
                          <p key={i} className="text-ink-secondary">• {w}</p>
                        ))}
                      </div>
                    )}

                    {result.signals && (
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">balanceDiffOrig</span>
                          <p className="font-semibold text-sm financial-num text-ink">
                            {formatINR(result.signals.balance_diff_orig)}
                          </p>
                        </div>
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">balanceDiffDest</span>
                          <p className="font-semibold text-sm financial-num text-ink">
                            {formatINR(result.signals.balance_diff_dest)}
                          </p>
                        </div>
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">origError</span>
                          <p className="font-semibold text-sm financial-num text-ink">
                            {formatINR(result.signals.orig_error)}
                          </p>
                        </div>
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">destError</span>
                          <p className="font-semibold text-sm financial-num text-ink">
                            {formatINR(result.signals.dest_error)}
                          </p>
                        </div>
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">isOrigDrained</span>
                          <p className="font-semibold text-sm text-ink">
                            {result.signals.is_orig_drained ? "Yes" : "No"}
                          </p>
                        </div>
                        <div className="rounded-btn bg-elevated border border-line p-3">
                          <span className="text-ink-muted">amountToOldBalOrig</span>
                          <p className="font-semibold text-sm financial-num text-ink">
                            {(Number(result.signals.amount_to_old_bal_orig) * 100).toFixed(2)}%
                          </p>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-ink-muted">
                      Note: Trained on synthetic PaySim-style data; probabilistic risk scores do not constitute proof of fraud.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </Reveal>
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Batch CSV Scoring</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-ink-secondary">
                Upload a CSV with columns: <code>type, amount, oldbalanceOrg, newbalanceOrig, oldbalanceDest, newbalanceDest</code>.
              </p>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-btn bg-gold px-4 py-2 text-sm font-medium text-[#F2F4F3] dark:text-[#12181F] hover:bg-[#1E6B3D] dark:hover:bg-[#9EC7EC] transition-colors">
                <FileSpreadsheet className="w-4 h-4" />
                <span>{submitting ? "Scoring..." : "Upload & Score CSV"}</span>
                <input type="file" accept=".csv" className="hidden" onChange={handleBatchUpload} />
              </label>
            </CardContent>
          </Card>

          {batchResult && (
            <>
              <div className="grid sm:grid-cols-3 gap-4">
                <MetricCard label="Rows Scored" value={String(batchResult.total_rows)} />
                <MetricCard label="Flagged" value={String(batchResult.flagged_count)} />
                <MetricCard
                  label="Average Risk"
                  value={`${(batchResult.avg_probability * 100).toFixed(2)}%`}
                />
              </div>
              <Card>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-elevated text-xs uppercase text-ink-muted">
                      <tr>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Probability</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {batchResult.preview.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3">{p.tx_type}</td>
                          <td className="px-4 py-3 financial-num">{formatINR(p.amount)}</td>
                          <td className="px-4 py-3 financial-num">
                            {(Number(p.fraud_prob) * 100).toFixed(2)}%
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={p.is_flagged ? "danger" : "success"}>
                              {p.is_flagged ? "Flagged" : "Clear"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
