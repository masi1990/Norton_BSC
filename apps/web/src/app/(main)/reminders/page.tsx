"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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

type TriggerOption = {
  value: string;
  label: string;
  description: string;
  group: "Do" | "Check" | "Act" | "Plan";
};

type ReminderOptions = {
  defaultTimezone: string;
  defaultLanguage: string;
  defaultSendTime: string;
  defaultTriggerTypes: string[];
  triggers: TriggerOption[];
};

const TIMEZONE_OPTIONS = [
  { value: "Africa/Nairobi", label: "East Africa Time — Nairobi (UTC+3)" },
  { value: "Africa/Kampala", label: "East Africa Time — Kampala (UTC+3)" },
  { value: "Africa/Dar_es_Salaam", label: "East Africa Time — Dar es Salaam (UTC+3)" },
  { value: "Africa/Addis_Ababa", label: "East Africa Time — Addis Ababa (UTC+3)" },
  { value: "UTC", label: "UTC" }
];

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "sw", label: "Swahili" }
];

const GROUP_ORDER: TriggerOption["group"][] = ["Plan", "Do", "Check", "Act"];

const FALLBACK_DEFAULTS: ReminderOptions = {
  defaultTimezone: "Africa/Nairobi",
  defaultLanguage: "en",
  defaultSendTime: "08:00",
  defaultTriggerTypes: ["missing_entry", "pending_review", "moderation_pending"],
  triggers: []
};

export default function RemindersPortalPage() {
  const [options, setOptions] = useState<ReminderOptions>(FALLBACK_DEFAULTS);
  const [pref, setPref] = useState<Preference>({
    enabled: true,
    timezone: FALLBACK_DEFAULTS.defaultTimezone,
    language: FALLBACK_DEFAULTS.defaultLanguage,
    digestMode: "weekly_digest",
    frequency: "weekly",
    triggerTypes: [...FALLBACK_DEFAULTS.defaultTriggerTypes],
    sendTimeLocal: FALLBACK_DEFAULTS.defaultSendTime
  });
  const [message, setMessage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([
      apiJson<ReminderOptions>("/api/reminders/options"),
      apiJson<Preference>("/api/reminders/preferences/me"),
      apiJson<{ count: number }>("/api/reminders/preferences/me/preview")
    ])
      .then(([opts, data, preview]) => {
        setOptions(opts);
        setErr(null);
        setPref(data);
        setPreviewCount(preview.count);
      })
      .catch((e: Error) => setErr(e.message));
  }, []);

  const triggersByGroup = useMemo(() => {
    const map = new Map<TriggerOption["group"], TriggerOption[]>();
    for (const group of GROUP_ORDER) map.set(group, []);
    for (const trigger of options.triggers) {
      map.get(trigger.group)?.push(trigger);
    }
    return map;
  }, [options.triggers]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    setErr(null);
    setSaving(true);
    try {
      await apiJson("/api/reminders/preferences/me", {
        method: "PUT",
        body: JSON.stringify(pref)
      });
      setMessage("Preferences saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setMessage(null);
    setErr(null);
    setSendingTest(true);
    try {
      const result = await apiJson<{ message?: string; delivered?: boolean }>(
        "/api/reminders/preferences/me/test-email",
        { method: "POST" }
      );
      setMessage(result.message ?? "Test reminder sent.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to send test email");
    } finally {
      setSendingTest(false);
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
        <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">PDCA · Do</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">6 · Reminder preferences</h1>
        <p className="mt-2 text-sm text-slate-600">
          Email reminders are sent through the organisation SMTP server as one consolidated message (not one email
          per event). By default, a weekly digest goes out on <strong>Monday at 08:00 (8am)</strong> in{" "}
          <strong>East Africa Time (Nairobi, UTC+3)</strong>, in <strong>English</strong>.
        </p>
        {previewCount !== null ? (
          <p className="mt-2 text-sm text-slate-700">
            Right now you have <strong>{previewCount}</strong> open item{previewCount === 1 ? "" : "s"} that would
            appear in your next digest.
          </p>
        ) : null}
      </div>
      {err ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
          {message}
        </p>
      ) : null}
      <form className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={save}>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={pref.enabled}
            onChange={(e) => setPref((p) => ({ ...p, enabled: e.target.checked }))}
          />
          Enable email reminders
        </label>

        <label className="block text-sm">
          <span className="font-medium text-slate-700">Timezone</span>
          <select
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
            value={pref.timezone}
            onChange={(e) => setPref((p) => ({ ...p, timezone: e.target.value }))}
          >
            {TIMEZONE_OPTIONS.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
            {!TIMEZONE_OPTIONS.some((tz) => tz.value === pref.timezone) ? (
              <option value={pref.timezone}>{pref.timezone}</option>
            ) : null}
          </select>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-slate-700">Language</span>
          <select
            className="mt-1 w-full max-w-xs rounded-md border border-slate-300 px-3 py-2"
            value={pref.language}
            onChange={(e) => setPref((p) => ({ ...p, language: e.target.value }))}
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-slate-700">Digest mode</span>
          <select
            className="mt-1 w-full max-w-xs rounded-md border border-slate-300 px-3 py-2"
            value={pref.digestMode}
            onChange={(e) =>
              setPref((p) => ({ ...p, digestMode: e.target.value as Preference["digestMode"] }))
            }
          >
            <option value="single">Single email per event (not recommended)</option>
            <option value="daily_digest">Daily digest — one email listing all items</option>
            <option value="weekly_digest">Weekly digest — one email listing all items (recommended)</option>
          </select>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-slate-700">Frequency</span>
          <select
            className="mt-1 w-full max-w-xs rounded-md border border-slate-300 px-3 py-2"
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
          <span className="font-medium text-slate-700">Send time (local HH:MM)</span>
          <input
            className="mt-1 w-full max-w-xs rounded-md border border-slate-300 px-3 py-2"
            value={pref.sendTimeLocal}
            onChange={(e) => setPref((p) => ({ ...p, sendTimeLocal: e.target.value }))}
            pattern="^\d{2}:\d{2}$"
            placeholder="08:00"
          />
          <span className="mt-1 block text-xs text-slate-500">
            Uses your selected timezone ({pref.timezone}). Weekly frequency sends on Mondays at this time.
          </span>
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-slate-800">Reminder triggers</legend>
          <p className="mt-1 text-xs text-slate-600">
            Select the events that should generate email for you. Grouped by PDCA phase.
          </p>
          <div className="mt-3 space-y-4">
            {GROUP_ORDER.map((group) => {
              const items = triggersByGroup.get(group) ?? [];
              if (items.length === 0) return null;
              return (
                <div key={group} className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</p>
                  <ul className="mt-2 space-y-2">
                    {items.map((trigger) => (
                      <li key={trigger.value}>
                        <label className="flex cursor-pointer items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-slate-300"
                            checked={pref.triggerTypes.includes(trigger.value)}
                            onChange={() => toggleTrigger(trigger.value)}
                          />
                          <span>
                            <span className="font-medium text-slate-800">{trigger.label}</span>
                            <span className="mt-0.5 block text-xs text-slate-600">{trigger.description}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving || pref.triggerTypes.length === 0}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save preferences"}
          </button>
          <button
            type="button"
            onClick={sendTest}
            disabled={sendingTest}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {sendingTest ? "Sending…" : "Send preview email"}
          </button>
        </div>
        {pref.triggerTypes.length === 0 ? (
          <p className="text-xs text-amber-800">Select at least one trigger before saving.</p>
        ) : null}
      </form>
    </div>
  );
}
