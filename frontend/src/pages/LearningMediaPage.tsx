import { useCallback, useEffect, useState } from "react";
import { BookOpen, Film, Sparkles } from "lucide-react";
import { apiRequest } from "../api/client";
import { StaggerGrid, StaggerItem } from "../components/motion/StaggerGrid";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";

interface MediaJob {
  id: string;
  job_type: string;
  status: string;
  created_at: string;
}

const LESSONS = [
  {
    title: "How Balance Discrepancies Signal Account-Drain Risk",
    body: "When an outgoing TRANSFER or CASH_OUT reports oldbalanceOrg - newbalanceOrig != amount (origError) or leaves newbalanceOrig == 0 (isOrigDrained), our pipeline flags elevated anomaly patterns.",
  },
  {
    title: "Separating Personal Finance from ML Fraud Inputs",
    body: "Manual expense entries do not fabricate sender/receiver bank balances. Only complete 6-field transfers are scored by the HistGradientBoostingClassifier.",
  },
  {
    title: "Budget Adherence & Savings Rate Health",
    body: "ShieldLedger combines your INR savings rate and monthly category budget adherence into a 0–100 Financial Health Score.",
  },
];

export function LearningMediaPage() {
  const [jobs, setJobs] = useState<MediaJob[]>([]);
  const [queuing, setQueuing] = useState(false);

  const loadJobs = useCallback(async () => {
    const data = await apiRequest<MediaJob[]>("/media/jobs");
    setJobs(data);
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleQueueManim = async () => {
    setQueuing(true);
    try {
      await apiRequest<MediaJob>("/media/jobs", {
        method: "POST",
        body: JSON.stringify({
          job_type: "manim_explainer",
          params: { scene: "FraudSignalsExplainer" },
        }),
      });
      await loadJobs();
    } finally {
      setQueuing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Learning & Media Studio</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Financial literacy explainers and isolated background Manim rendering jobs.
          </p>
        </div>
        <Button onClick={handleQueueManim} disabled={queuing}>
          <Sparkles className="w-4 h-4" />
          {queuing ? "Queuing..." : "Queue Manim Explainer Job"}
        </Button>
      </div>

      <StaggerGrid className="grid md:grid-cols-3 gap-4">
        {LESSONS.map((l) => (
          <StaggerItem key={l.title}>
            <Card className="h-full">
              <CardHeader>
                <CardTitle>{l.title}</CardTitle>
                <BookOpen className="w-4 h-4 text-gold shrink-0" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-ink-secondary leading-relaxed">{l.body}</p>
              </CardContent>
            </Card>
          </StaggerItem>
        ))}
      </StaggerGrid>

      <Card>
        <CardHeader>
          <CardTitle>Background Media Jobs (Isolated Worker)</CardTitle>
          <Film className="w-4 h-4 text-ink-muted" />
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {jobs.length === 0 ? (
            <p className="text-ink-muted">
              No media jobs queued yet. Click "Queue Manim Explainer Job" above to schedule a render.
            </p>
          ) : (
            jobs.map((j) => (
              <div
                key={j.id}
                className="flex items-center justify-between py-2 border-b last:border-b-0 border-line"
              >
                <div>
                  <span className="font-medium text-ink">{j.job_type}</span>
                  <span className="ml-2 text-xs text-ink-muted">{j.id.slice(0, 8)}…</span>
                </div>
                <Badge tone={j.status === "completed" ? "success" : "gold"}>{j.status}</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
