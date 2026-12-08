import React, { useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import type { ThemeMode, User } from "../types/api";

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(user?.profile?.full_name ?? "");
  const [themePref, setThemePref] = useState<ThemeMode>(user?.profile?.theme ?? theme);
  const [threshold, setThreshold] = useState(
    user?.profile?.default_fraud_threshold ?? "0.50",
  );
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    try {
      await apiRequest<User>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName,
          preferred_currency: "₹",
          theme: themePref,
          default_fraud_threshold: Number(threshold),
        }),
      });
      setTheme(themePref);
      await refreshUser();
      setProfileMsg("Profile preferences saved.");
    } catch (err) {
      setProfileMsg(err instanceof ApiError ? err.message : "Failed to save profile.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      await apiRequest<void>("/users/me/password", {
        method: "PATCH",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg("Password updated. Other sessions have been revoked.");
    } catch (err) {
      setPwMsg(err instanceof ApiError ? err.message : "Failed to update password.");
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="type-page-title text-ink">Profile & Settings</h1>
        <p className="text-sm text-ink-secondary mt-1">
          Manage your INR display preferences, Graphite Champagne theme, fraud threshold, and credentials.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <Input
              label="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Currency
                </label>
                <div className="w-full rounded-btn border px-3.5 py-2 text-sm bg-elevated border-line text-ink">
                  ₹ INR (en-IN)
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Theme
                </label>
                <select
                  value={themePref}
                  onChange={(e) => setThemePref(e.target.value as ThemeMode)}
                  className="w-full rounded-btn border px-3.5 py-2 text-sm bg-elevated border-line text-ink focus:outline-none focus:ring-2 focus:ring-gold"
                >
                  <option value="dark">Dark (Graphite Champagne)</option>
                  <option value="light">Light (Warm Ivory)</option>
                </select>
              </div>
              <Input
                label="Fraud Threshold (0.05–0.95)"
                type="number"
                step="0.05"
                min="0.05"
                max="0.95"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </div>
            {profileMsg && <p className="text-sm text-gold">{profileMsg}</p>}
            <Button type="submit">Save Preferences</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <Input
              label="Current Password"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <Input
              label="New Password"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            {pwMsg && <p className="text-sm text-gold">{pwMsg}</p>}
            <Button type="submit" variant="secondary">
              Update Password
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
