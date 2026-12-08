import { useCallback, useEffect, useState } from "react";
import { Check, ShieldAlert } from "lucide-react";
import { apiRequest } from "../api/client";
import { Reveal } from "../components/motion/Reveal";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { formatINR } from "../lib/currency";
import type {
  FraudAuditLog,
  FraudPrediction,
  FraudPredictionListResponse,
  NotificationItem,
  ReviewStatus,
} from "../types/api";

export function SecurityCenterPage() {
  const [flaggedOnly, setFlaggedOnly] = useState(true);
  const [predictions, setPredictions] = useState<FraudPrediction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedAudit, setSelectedAudit] = useState<{
    predId: string;
    logs: FraudAuditLog[];
  } | null>(null);

  const load = useCallback(async () => {
    const query = flaggedOnly ? "?is_flagged=true&limit=50" : "?limit=50";
    const [preds, notifs] = await Promise.all([
      apiRequest<FraudPredictionListResponse>(`/fraud/predictions${query}`),
      apiRequest<NotificationItem[]>("/notifications"),
    ]);
    setPredictions(preds.items);
    setNotifications(notifs);
  }, [flaggedOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReview = async (id: string, status: ReviewStatus) => {
    await apiRequest(`/fraud/predictions/${id}/review`, {
      method: "PATCH",
      body: JSON.stringify({ review_status: status, notes: `Marked ${status} in Security Center` }),
    });
    await load();
  };

  const handleViewAudit = async (predId: string) => {
    const logs = await apiRequest<FraudAuditLog[]>(`/fraud/predictions/${predId}/audit`);
    setSelectedAudit({ predId, logs });
  };

  const handleMarkRead = async (notifId: string) => {
    await apiRequest(`/notifications/${notifId}/read`, { method: "PATCH" });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Security Center</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Review flagged predictions, inspect immutable audit trails, and manage alerts.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setFlaggedOnly((prev) => !prev)}
        >
          {flaggedOnly ? "Showing Flagged Only" : "Showing All Predictions"}
        </Button>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Reveal className="lg:col-span-2 min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>Prediction Review Queue</CardTitle>
              <ShieldAlert className="w-4 h-4 text-gold" />
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-elevated text-xs uppercase text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Prob</th>
                    <th className="px-4 py-3">Review</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {predictions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                        No predictions in this view.
                      </td>
                    </tr>
                  ) : (
                    predictions.map((p) => (
                      <tr key={p.id} className="hover:bg-hover/60 transition-colors">
                        <td className="px-4 py-3">{p.tx_type}</td>
                        <td className="px-4 py-3 financial-num">{formatINR(p.amount)}</td>
                        <td className="px-4 py-3 financial-num">
                          {(Number(p.fraud_prob) * 100).toFixed(1)}%
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            tone={
                              p.review_status === "confirmed_fraud"
                                ? "danger"
                                : p.review_status === "false_positive"
                                  ? "success"
                                  : "warning"
                            }
                          >
                            {p.review_status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => handleReview(p.id, "confirmed_fraud")}
                          >
                            Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleReview(p.id, "false_positive")}
                          >
                            False Pos
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleViewAudit(p.id)}
                          >
                            Audit
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.08}>
          <Card>
            <CardHeader>
              <CardTitle>Notifications</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {notifications.length === 0 ? (
                <p className="text-sm text-ink-muted">No notifications.</p>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-btn border p-3 text-xs space-y-1 transition-opacity ${
                      n.is_read
                        ? "border-line opacity-65 bg-elevated"
                        : "border-gold/40 bg-gold/10"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{n.title}</span>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="text-gold hover:underline inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" /> Read
                        </button>
                      )}
                    </div>
                    <p className="text-ink-secondary">{n.body}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      {selectedAudit && (
        <Card>
          <CardHeader>
            <CardTitle>Audit Trail ({selectedAudit.predId.slice(0, 8)}…)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {selectedAudit.logs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between border-b last:border-b-0 border-line py-2"
              >
                <div>
                  <span className="font-semibold uppercase text-gold">{log.action}</span>
                  {log.new_status && (
                    <span className="ml-2 text-ink-secondary">→ {log.new_status}</span>
                  )}
                  {log.notes && <p className="text-ink-muted">{log.notes}</p>}
                </div>
                <span className="text-ink-muted">{new Date(log.created_at).toLocaleString()}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
