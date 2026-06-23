"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { apiJson } from "@/lib/api";

type Preference = {
  enabled: boolean;
  timezone: string;
  language: string;
  digestMode: "single" | "daily_digest" | "weekly_digest";
  frequency: "daily" | "weekly" | "monthly" | "custom";
  triggerTypes: string[];
  sendTimeLocal: string;
};

const TRIGGER_OPTIONS = [
  { value: "missing_entry", label: "Missing monthly update" },
  { value: "pending_review", label: "Pending manager review" },
  { value: "moderation_pending", label: "Moderation pending" },
  { value: "due_soon", label: "Due soon" },
  { value: "overdue", label: "Overdue" }
];

export default function RemindersPortalPage() {
  const [pref, setPref] = useState<Preference>({
    enabled: true,
    timezone: "UTC",
    language: "en",
    digestMode: "daily_digest",
    frequency: "daily",
    triggerTypes: ["missing_entry", "pending_review"],
    sendTimeLocal: "09:00"
  });
  const [message, setMessage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    apiJson<Preference>("/api/reminders/preferences/me")
      .then((data) => {
        setErr(null);
        setPref(data);
      })
      .catch((e: Error) => setErr(e.message));
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    setErr(null);
    try {
      await apiJson("/api/reminders/preferences/me", {
        method: "PUT",
        body: JSON.stringify(pref)
      });
      setMessage("Preferences saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed");
    }
  };

  const sendTest = async () => {
    setMessage(null);
    setErr(null);
    try {
      await apiJson("/api/reminders/preferences/me/test-email", { method: "POST" });
      setMessage("Test reminder queued (dispatch log + audit).");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  };

  const toggleTrigger = (value: string) => {
    setPref((p) => ({
      ...p,
      triggerTypes: p.triggerTypes.includes(value)
        ? p.triggerTypes.filter((t) => t !== value)
        : [...p.triggerTypes, value]
    }));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">6 · Reminder preferences</h1>
        <p className="mt-1 text-slate-600">
          User-level email preferences and test send (scheduler integration in a later phase).
        </p>
        <CascadeHelpCallout variant="do" className="mt-3" />
      </div>
      {err ? (
        <p className="text-sm text-rose-700">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>
        </p>
      ) : null}
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
      <form className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={save}>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={pref.enabled}
            onChange={(e) => setPref((p) => ({ ...p, enabled: e.target.checked }))}
          />
          Enable reminders
        </label>
        <label className="block text-sm">
          Timezone
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
            value={pref.timezone}
            onChange={(e) => setPref((p) => ({ ...p, timezone: e.target.value }))}
          />
        </label>
        <label className="block text-sm">
          Language
          <input
            className="mt-1 w-full max-w-xs rounded border border-slate-300 px-2 py-1.5"
            value={pref.language}
            onChange={(e) => setPref((p) => ({ ...p, language: e.target.value }))}
          />
        </label>
        <label className="block text-sm">
          Digest mode
          <select
            className="mt-1 w-full max-w-xs rounded border border-slate-300 px-2 py-1.5"
            value={pref.digestMode}
            onChange={(e) =>
              setPref((p) => ({ ...p, digestMode: e.target.value as Preference["digestMode"] }))
            }
          >
            <option value="single">Single</option>
            <option value="daily_digest">Daily digest</option>
            <option value="weekly_digest">Weekly digest</option>
          </select>
        </label>
        <label className="block text-sm">
          Frequency
          <select
            className="mt-1 w-full max-w-xs rounded border border-slate-300 px-2 py-1.5"
            value={pref.frequency}
            onChange={(e) =>
              setPref((p) => ({ ...p, frequency: e.target.value as Preference["frequency"] }))
            }
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <label className="block text-sm">
          Send time (local HH:MM)
          <input
            className="mt-1 w-full max-w-xs rounded border border-slate-300 px-2 py-1.5"
            value={pref.sendTimeLocal}
            onChange={(e) => setPref((p) => ({ ...p, sendTimeLocal: e.target.value }))}
            pattern="^\d{2}:\d{2}$"
          />
        </label>
        <fieldset>
          <legend className="text-sm font-medium">Trigger types</legend>
          <ul className="mt-2 space-y-1">
            {TRIGGER_OPTIONS.map((o) => (
              <li key={o.value}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={pref.triggerTypes.includes(o.value)}
                    onChange={() => toggleTrigger(o.value)}
                  />
                  {o.label}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="rounded bg-slate-900 px-4 py-2 text-sm text-white">
            Save preferences
          </button>
          <button
            type="button"
            onClick={sendTest}
            className="rounded border border-slate-300 bg-white px-4 py-2 text-sm"
          >
            Send test email
          </button>
        </div>
      </form>
    </div>
  );
}
