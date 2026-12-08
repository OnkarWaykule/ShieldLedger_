import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthPageLayout } from "../components/auth/AuthPageLayout";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { useAuth } from "../context/AuthContext";

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await register(email, password, fullName);
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to create account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageLayout>
      <Card surface="matte">
        <CardContent className="space-y-6 p-7">
          <div className="flex flex-col items-center text-center space-y-2">
            <Link to="/" className="flex items-center gap-2 text-ink font-display font-semibold">
              <div className="h-8 w-8 rounded-btn bg-gold/15 border border-gold/40 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-gold" />
              </div>
              <span>ShieldLedger</span>
            </Link>
            <h1 className="type-section-title text-ink">Create your account</h1>
            <p className="text-sm text-ink-secondary">
              Start tracking INR finances and scoring transaction risk.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-btn bg-semantic-danger/15 border border-semantic-danger/40 px-3.5 py-2.5 text-sm text-semantic-danger"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Full Name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Morgan"
            />
            <Input
              label="Email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Input
              label="Password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating account..." : "Create Account"}
            </Button>
          </form>

          <p className="text-center text-sm text-ink-secondary">
            Already have an account?{" "}
            <Link to="/login" className="text-gold hover:underline font-medium">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthPageLayout>
  );
}
