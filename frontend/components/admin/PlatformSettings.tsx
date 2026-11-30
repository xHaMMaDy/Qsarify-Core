"use client"

import { useEffect, useState } from "react"
import { Save, Database, Shield, Bell, Activity } from "lucide-react"
import { toast } from "sonner"

export default function PlatformSettings() {
  const [settings, setSettings] = useState({
    maintenanceMode: false,
    userRegistration: true,
    emailNotifications: true,
    maxPredictionsPerUser: 100,
    maxModelSize: 50, // MB
  })

  const [targetIntelligence, setTargetIntelligence] = useState({
    enabled: false,
    target_modeling_workspace_v2: false,
    access_mode: "authenticated_only",
    chat_layout: "inline",
    public_daily_analyses: 10,
    authenticated_daily_analyses: 20,
    public_daily_chat_requests: 30,
    authenticated_daily_chat_requests: 100,
    max_response_tokens: 4096,
    max_uploads_per_analysis: 10,
    max_upload_bytes: 20 * 1024 * 1024,
    provider_primary: "openrouter",
    provider_fallbacks: ["openai", "azure", "anthropic"] as string[],
    allowed_models: [] as string[],
    monthly_budget_alert_percentages: [80, 100],
  })
  const [providerStatus, setProviderStatus] = useState<Record<string, boolean>>({})
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [usage, setUsage] = useState<{
    window_days: number
    totals: { events: number; input_tokens: number; output_tokens: number; estimated_cost: number }
    by_model: Record<string, { events: number; input_tokens: number; output_tokens: number; estimated_cost: number }>
    note?: string
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/admin/target-intelligence/settings", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load Target Intelligence settings")
        return response.json()
      })
      .then((payload) => {
        if (payload.settings) setTargetIntelligence((current) => ({ ...current, ...payload.settings }))
        if (payload.provider_status) setProviderStatus(payload.provider_status)
      })
      .catch((error) => {
        if (error?.name !== "AbortError") toast.error(error.message || "Unable to load Target Intelligence settings")
      })
      .finally(() => setSettingsLoading(false))

    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/admin/target-intelligence/usage?days=30", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load Target Intelligence usage")
        return response.json()
      })
      .then((payload) => setUsage(payload))
      .catch((error) => {
        if (error?.name !== "AbortError") toast.error(error.message || "Unable to load Target Intelligence usage")
      })
    return () => controller.abort()
  }, [])

  const handleSave = async () => {
    setSettingsSaving(true)
    try {
      const response = await fetch("/api/admin/target-intelligence/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(targetIntelligence),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || "Unable to save Target Intelligence settings")
      if (payload.settings) setTargetIntelligence((current) => ({ ...current, ...payload.settings }))
      if (payload.provider_status) setProviderStatus(payload.provider_status)
      toast.success("Target Intelligence settings saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save Target Intelligence settings")
    } finally {
      setSettingsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="admin-card p-6 lg:col-span-2">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-lg font-semibold text-foreground">Target Intelligence</h3>
              <p className="text-muted-foreground text-sm">
                Configure literature-guided target prioritisation. Provider keys remain deployment secrets.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <span className="sr-only">Enable Target Intelligence</span>
              <input
                type="checkbox"
                checked={targetIntelligence.enabled}
                disabled={settingsLoading}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, enabled: event.target.checked }))}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-secondary peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <label className="flex items-start gap-3 rounded-xl border border-foreground/15 bg-foreground/5 p-3 text-sm text-foreground md:col-span-2 xl:col-span-4">
              <input
                type="checkbox"
                checked={targetIntelligence.target_modeling_workspace_v2}
                disabled={settingsLoading}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, target_modeling_workspace_v2: event.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-foreground/30 bg-background text-primary focus:ring-primary/40"
              />
              <span>
                <span className="block font-medium">Target Modeling Workspace V2</span>
                <span className="mt-1 block text-xs text-muted-foreground">Disabled by default. Enable only after the Study Workspace contract, RLS, worker, and rollout gates pass.</span>
              </span>
            </label>
            <label className="text-sm text-foreground">
              Access mode
              <select
                value={targetIntelligence.access_mode}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, access_mode: event.target.value }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              >
                <option value="authenticated_only">Authenticated users only</option>
                <option value="public">Public trial + quotas</option>
              </select>
            </label>
            <label className="text-sm text-foreground">
              Chat presentation
              <select
                value={targetIntelligence.chat_layout}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, chat_layout: event.target.value }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              >
                <option value="inline">Inline report card</option>
                <option value="docked">Docked Messenger tab</option>
              </select>
              <span className="mt-1 block text-xs text-muted-foreground">Choose how users access report chat after a result is available.</span>
            </label>
            <label className="text-sm text-foreground">
              Anonymous analyses/day
              <input
                type="number"
                min={0}
                value={targetIntelligence.public_daily_analyses}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, public_daily_analyses: Number(event.target.value) }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              />
            </label>
            <label className="text-sm text-foreground">
              Authenticated analyses/day
              <input
                type="number"
                min={0}
                value={targetIntelligence.authenticated_daily_analyses}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, authenticated_daily_analyses: Number(event.target.value) }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              />
            </label>
            <label className="text-sm text-foreground">
              Anonymous report chats/day
              <input
                type="number"
                min={0}
                value={targetIntelligence.public_daily_chat_requests}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, public_daily_chat_requests: Number(event.target.value) }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              />
            </label>
            <label className="text-sm text-foreground">
              Authenticated report chats/day
              <input
                type="number"
                min={0}
                value={targetIntelligence.authenticated_daily_chat_requests}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, authenticated_daily_chat_requests: Number(event.target.value) }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              />
            </label>
            <label className="text-sm text-foreground">
              Max response tokens
              <input
                type="number"
                min={256}
                value={targetIntelligence.max_response_tokens}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, max_response_tokens: Number(event.target.value) }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              />
            </label>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-sm text-foreground">
              Primary provider
              <select
                value={targetIntelligence.provider_primary}
                onChange={(event) => setTargetIntelligence((current) => ({ ...current, provider_primary: event.target.value }))}
                className="mt-2 w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground"
              >
                {['openrouter', 'openai', 'azure', 'anthropic'].map((provider) => (
                  <option key={provider} value={provider}>{provider}</option>
                ))}
              </select>
            </label>
            <div>
              <span className="text-sm text-foreground">Provider configuration status</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {['openrouter', 'openai', 'azure', 'anthropic'].map((provider) => (
                  <span key={provider} className={`px-2.5 py-1 rounded-full text-xs ${providerStatus[provider] ? 'bg-emerald-500/15 text-emerald-300' : 'bg-foreground/10 text-muted-foreground'}`}>
                    {provider}: {providerStatus[provider] ? 'configured' : 'not configured'}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Keys are configured server-side and are never entered or returned here.</p>
            </div>
          </div>
        </div>

        <div className="admin-card p-6 lg:col-span-2">
          <div className="flex items-center gap-3 mb-4">
            <Activity className="w-5 h-5 text-primary" />
            <div>
              <h3 className="text-lg font-semibold text-foreground">Target Intelligence usage</h3>
              <p className="text-muted-foreground text-sm">Provider request metadata for the last {usage?.window_days || 30} days; prompts and provider keys are never shown.</p>
            </div>
          </div>
          {usage ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-lg bg-foreground/5 p-3"><div className="text-xs text-muted-foreground">Events</div><div className="text-xl font-semibold text-foreground">{usage.totals.events}</div></div>
                <div className="rounded-lg bg-foreground/5 p-3"><div className="text-xs text-muted-foreground">Input tokens</div><div className="text-xl font-semibold text-foreground">{usage.totals.input_tokens.toLocaleString()}</div></div>
                <div className="rounded-lg bg-foreground/5 p-3"><div className="text-xs text-muted-foreground">Output tokens</div><div className="text-xl font-semibold text-foreground">{usage.totals.output_tokens.toLocaleString()}</div></div>
                <div className="rounded-lg bg-foreground/5 p-3"><div className="text-xs text-muted-foreground">Estimated cost</div><div className="text-xl font-semibold text-foreground">{usage.totals.estimated_cost ? `$${usage.totals.estimated_cost.toFixed(4)}` : "Unavailable"}</div></div>
              </div>
              <div className="mt-4 space-y-2">
                {Object.entries(usage.by_model).map(([model, values]) => (
                  <div key={model} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-foreground/10 px-3 py-2 text-sm">
                    <span className="text-foreground break-all">{model}</span>
                    <span className="text-muted-foreground">{values.events} events · {(values.input_tokens + values.output_tokens).toLocaleString()} tokens</span>
                  </div>
                ))}
                {Object.keys(usage.by_model).length === 0 && <p className="text-sm text-muted-foreground">No Target Intelligence provider usage recorded in this window.</p>}
              </div>
              {usage.note && <p className="mt-3 text-xs text-muted-foreground">{usage.note}</p>}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Loading usage…</p>
          )}
        </div>

        <div className="admin-card p-6">
          <div className="flex items-center gap-3 mb-4">
            <Shield className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-semibold text-foreground">Security Settings</h3>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-foreground font-medium">Maintenance Mode</label>
                <p className="text-muted-foreground text-sm">Temporarily disable the platform</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-secondary peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-foreground font-medium">User Registration</label>
                <p className="text-muted-foreground text-sm">Allow new users to register</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.userRegistration}
                  onChange={(e) => setSettings({ ...settings, userRegistration: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-secondary peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
            </div>
          </div>
        </div>

        <div className="admin-card p-6">
          <div className="flex items-center gap-3 mb-4">
            <Bell className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-semibold text-foreground">Notification Settings</h3>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-foreground font-medium">Email Notifications</label>
                <p className="text-muted-foreground text-sm">Send system notifications via email</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.emailNotifications}
                  onChange={(e) => setSettings({ ...settings, emailNotifications: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-secondary peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
            </div>
          </div>
        </div>

        <div className="admin-card p-6">
          <div className="flex items-center gap-3 mb-4">
            <Database className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-semibold text-foreground">System Limits</h3>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-foreground font-medium mb-2">Max Predictions per User</label>
              <input
                type="number"
                value={settings.maxPredictionsPerUser}
                onChange={(e) => setSettings({ ...settings, maxPredictionsPerUser: Number.parseInt(e.target.value) })}
                className="w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-foreground font-medium mb-2">Max Model Size (MB)</label>
              <input
                type="number"
                value={settings.maxModelSize}
                onChange={(e) => setSettings({ ...settings, maxModelSize: Number.parseInt(e.target.value) })}
                className="w-full px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={settingsSaving || settingsLoading}
          className="px-6 py-3 bg-primary hover:bg-primary/90 text-white rounded-lg flex items-center gap-2 transition-colors"
        >
          <Save className="w-4 h-4" />
          {settingsSaving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  )
}
