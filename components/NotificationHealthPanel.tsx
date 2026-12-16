"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Activity, RefreshCw, Send } from "lucide-react";
import { getBrowserNotificationPermission } from "@/lib/notifications";
import {
  type LocalPushDiagnostics,
  detectPushSupport,
  getLocalPushDiagnostics,
} from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";
import { formatDisplayTime } from "@/lib/utils";

interface ServerHealthData {
  authenticated: boolean;
  serverConfig: {
    vapidConfigured: boolean;
    cronSecretConfigured: boolean;
    secretKeyConfigured: boolean;
  };
  deviceCount: number;
  deviceOnServer: boolean | null;
  recentLogs: {
    id: string;
    contestName: string;
    platform: string;
    offsetKey: string;
    channel: string;
    status: string;
    deliveredAt: string;
    errorMessage: string | null;
  }[];
}

interface NotificationHealthPanelProps {
  timezone: string;
  compact?: boolean;
}

export default function NotificationHealthPanel({
  timezone,
  compact = false,
}: NotificationHealthPanelProps) {
  const auth = useAuth();
  const isSignedIn = Boolean(auth.user);

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const [localDiag, setLocalDiag] = useState<LocalPushDiagnostics>({
    swRegistered: false,
    swState: "missing",
    hasDeviceSubscription: false,
    deviceEndpoint: null,
  });
  const [serverHealth, setServerHealth] = useState<ServerHealthData | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [testPushMsg, setTestPushMsg] = useState<string | null>(null);
  const [testPushOk, setTestPushOk] = useState<boolean | null>(null);

  const fetchDiagnostics = useCallback(async () => {
    const local = await getLocalPushDiagnostics();
    const q = local.deviceEndpoint
      ? `?endpoint=${encodeURIComponent(local.deviceEndpoint)}`
      : "";
    let server: ServerHealthData | null = null;
    try {
      const res = await fetch(`/api/push/health${q}`, { cache: "no-store" });
      if (res.ok) {
        server = (await res.json()) as ServerHealthData;
      }
    } catch {
      // Ignore transient network errors when offline
    }
    return { local, server };
  }, []);

  const refreshDiagnostics = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const { local, server } = await fetchDiagnostics();
      setLocalDiag(local);
      if (server) setServerHealth(server);
    } catch {
      // Ignore transient network errors when offline
    } finally {
      setLoadingHealth(false);
    }
  }, [fetchDiagnostics]);

  useEffect(() => {
    if (!mounted) return;
    let active = true;
    void fetchDiagnostics()
      .then(({ local, server }) => {
        if (!active) return;
        setLocalDiag(local);
        if (server) setServerHealth(server);
      })
      .catch(() => {
        // Ignore transient network errors when offline
      });
    return () => {
      active = false;
    };
  }, [mounted, isSignedIn, auth.pushEndpointCount, fetchDiagnostics]);

  const handleSendTestPushNow = async () => {
    setTestPushMsg(null);
    setTestPushOk(null);
    if (!auth.user) return;
    setTestingPush(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: string;
        error?: string;
      };
      setTestPushOk(Boolean(data.ok));
      setTestPushMsg(data.summary ?? data.error ?? `HTTP ${res.status}`);
      await auth.refreshCloudState();
      await refreshDiagnostics();
    } catch {
      setTestPushOk(false);
      setTestPushMsg("Could not reach push test endpoint. Check your connection.");
    } finally {
      setTestingPush(false);
    }
  };

  const pushSupport = mounted ? detectPushSupport() : null;
  const perm = mounted ? getBrowserNotificationPermission() : "default";

  const rows: { label: string; value: string; ok?: boolean }[] = [
    {
      label: "Permission",
      value: !mounted
        ? "Checking..."
        : perm === "granted"
          ? "Granted"
          : perm === "denied"
            ? "Blocked"
            : perm === "unsupported"
              ? "Unsupported"
              : "Not granted yet (Ask)",
      ok: perm === "granted",
    },
    {
      label: "Service worker",
      value: !mounted
        ? "Checking..."
        : localDiag.swRegistered
          ? `Registered (${localDiag.swState})`
          : localDiag.swState === "unsupported"
            ? "Unsupported"
            : "Not registered",
      ok: localDiag.swRegistered && localDiag.swState === "active",
    },
    {
      label: "This device subscription",
      value: !mounted
        ? "Checking..."
        : localDiag.hasDeviceSubscription
          ? "Present on device"
          : "None on this device",
      ok: localDiag.hasDeviceSubscription,
    },
    {
      label: "Server subscription row",
      value: !isSignedIn
        ? "Sign in to check"
        : serverHealth?.deviceOnServer === true
          ? "Matched on server"
          : serverHealth?.deviceOnServer === false
            ? "Missing on server"
            : localDiag.hasDeviceSubscription
              ? "Checking..."
              : "No local endpoint",
      ok: Boolean(serverHealth?.deviceOnServer),
    },
    {
      label: "Your stored devices",
      value: isSignedIn
        ? `${serverHealth?.deviceCount ?? auth.pushEndpointCount} device${
            (serverHealth?.deviceCount ?? auth.pushEndpointCount) === 1 ? "" : "s"
          }`
        : "Sign in to view",
      ok: (serverHealth?.deviceCount ?? auth.pushEndpointCount) > 0,
    },
    {
      label: "Server push config",
      value: serverHealth
        ? `VAPID ${serverHealth.serverConfig.vapidConfigured ? "Yes" : "No"} · Cron ${
            serverHealth.serverConfig.cronSecretConfigured ? "Yes" : "No"
          } · Key ${serverHealth.serverConfig.secretKeyConfigured ? "Yes" : "No"}`
        : pushSupport?.vapidConfigured
          ? "VAPID key present"
          : "Checking...",
      ok: Boolean(
        serverHealth?.serverConfig.vapidConfigured &&
          serverHealth?.serverConfig.cronSecretConfigured &&
          serverHealth?.serverConfig.secretKeyConfigured
      ),
    },
  ];

  return (
    <section
      className="detail-stat-card space-y-4"
      aria-label="Notification health"
      data-testid="notification-health-panel"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Activity size={14} style={{ color: "var(--accent-text)" }} aria-hidden="true" />
          <h2 className="h2">Notification health</h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isSignedIn && (
            <button
              type="button"
              className="btn-primary !text-xs"
              disabled={testingPush}
              onClick={() => void handleSendTestPushNow()}
            >
              <Send size={12} aria-hidden="true" />
              <span>{testingPush ? "Sending push..." : "Send test push now"}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-ghost !text-xs"
            disabled={loadingHealth}
            onClick={() => void refreshDiagnostics()}
            aria-label="Refresh notification health"
          >
            <RefreshCw
              size={12}
              aria-hidden="true"
              style={{ animation: loadingHealth ? "spin 1s linear infinite" : "none" }}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {testPushMsg && (
        <p
          role="status"
          className="text-xs font-medium px-3 py-2 rounded border"
          style={{
            borderColor: testPushOk ? "var(--live-border)" : "var(--border-amber)",
            background: testPushOk ? "var(--live-bg)" : "var(--bg-overlay)",
            color: testPushOk ? "var(--live-text)" : "var(--text-primary)",
          }}
        >
          {testPushMsg}
        </p>
      )}

      <dl className={`grid grid-cols-1 ${compact ? "sm:grid-cols-2" : ""} gap-2 text-xs`}>
        {rows.map((r) => (
          <div
            key={r.label}
            className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--border)", background: "var(--bg-overlay)" }}
          >
            <dt style={{ color: "var(--text-muted)" }}>{r.label}</dt>
            <dd
              className="font-mono text-[11px] text-right truncate"
              style={{
                color:
                  r.ok === true
                    ? "var(--live-text)"
                    : "var(--text-primary)",
              }}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>

      {isSignedIn && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
            Recent server dispatch log (last 5)
          </p>
          {!serverHealth || serverHealth.recentLogs.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              No server push deliveries recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto border rounded" style={{ borderColor: "var(--border)" }}>
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="font-mono uppercase" style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}>
                    <th className="px-2.5 py-1.5 font-medium">Time</th>
                    <th className="px-2.5 py-1.5 font-medium">Contest</th>
                    <th className="px-2.5 py-1.5 font-medium">Status</th>
                    <th className="px-2.5 py-1.5 font-medium">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {serverHealth.recentLogs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td className="px-2.5 py-1.5 font-mono whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                        {formatDisplayTime(Date.parse(log.deliveredAt), timezone)}
                      </td>
                      <td className="px-2.5 py-1.5 max-w-[160px] truncate" style={{ color: "var(--text-primary)" }}>
                        {log.contestName} ({log.offsetKey})
                      </td>
                      <td className="px-2.5 py-1.5 font-mono whitespace-nowrap" style={{ color: log.status === "sent" ? "var(--live-text)" : "var(--text-amber)" }}>
                        {log.status}
                      </td>
                      <td className="px-2.5 py-1.5 max-w-[180px] truncate" style={{ color: "var(--text-muted)" }} title={log.errorMessage ?? undefined}>
                        {log.errorMessage ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
