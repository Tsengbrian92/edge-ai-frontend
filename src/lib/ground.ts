export type Snapshot = {
  uav_id: string;
  route: string;
  state: string;
  data: Record<string, unknown> | null;
  age_s: number | null;
  error?: string | null;
  received_at?: string;
  sequence?: number;
  session?: string;
  http_status?: number;
  clientAt?: number;
};
export type Uav = {
  transport?: string;
  dds_state?: string;
  drone_session?: string;
  uav_id: string;
  bridge_state: string;
  bridge_session: string | null;
  gateway_state: string;
  flight_state: string;
  writes_enabled: boolean;
  telemetry: Snapshot;
};
export type Command = {
  id: string;
  uav_id: string;
  route: string;
  state: string;
  body?: Record<string, unknown>;
  expected_mode?: string;
  created_at: string;
  updated_at: string;
  error?: string;
  resolution?: { note: string };
  gateway_result?: Record<string, unknown>;
  success_semantics?: string;
};
export type GroundEvent = {
  type: string;
  time?: string;
  event_id?: number;
  uav_id?: string;
  command?: Command;
  error?: string;
  bridge_state?: string;
  server_session?: string;
};
export const terminal = new Set([
  "SUCCEEDED",
  "FAILED",
  "REJECTED",
  "UNKNOWN",
  "CANCELLED",
]);
export const stateLabels: Record<string, string> = {
  QUEUED: "等待派送",
  SENT: "已派送・等待回覆",
  ACKNOWLEDGED: "已接受・確認狀態中",
  SUCCEEDED: "已完成",
  FAILED: "執行失敗",
  REJECTED: "未執行",
  UNKNOWN: "結果待確認",
  CANCELLED: "已取消",
};
export function label(id: string) {
  const m = id.match(/^uav(\d+)$/);
  return m ? `UAV ${m[1].padStart(2, "0")}` : id;
}
export function numeric(
  data: Record<string, unknown> | null | undefined,
  key: string,
): number | null {
  const v = data?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function age(snapshot?: Snapshot | null): number | null {
  return snapshot?.age_s == null
    ? null
    : snapshot.age_s + (Date.now() - (snapshot.clientAt ?? Date.now())) / 1000;
}
export function fresh(u?: Uav): boolean {
  return (
    !!u &&
    u.bridge_state === "online" &&
    u.telemetry.state === "fresh" &&
    (age(u.telemetry) ?? Infinity) <= 3
  );
}
export function health(u?: Uav): { text: string; tone: string } {
  if (!u) return { text: "等待連線", tone: "muted" };
  if (u.bridge_state === "conflict")
    return { text: "機體識別衝突", tone: "danger" };
  if (u.bridge_state !== "online") return { text: "離線", tone: "danger" };
  if (!fresh(u)) return { text: "資料過期", tone: "warning" };
  return { text: "資料正常", tone: "good" };
}
export function explain(error?: string | null) {
  const map: Record<string, string> = {
    arming_mode_requires_guided_or_stabilize:"目前模式不適合解鎖，請先明確切換到 GUIDED 或 STABILIZE。",
    gateway_reported_failure:"飛控或上游服務拒絕執行，請查看檢查訊息與 ACK。",
    ground_control_disabled: "Ground 尚未開啟控制權限",
    bridge_writes_disabled: "此 UAV 未開啟控制權限",
    bridge_offline: "UAV 連線中斷",
    bridge_conflict: "相同 UAV ID 有衝突，暫停控制",
    unresolved_command_outcome: "有操作結果尚未確認，請先查驗",
    fresh_telemetry_required: "需要有效的最新遙測",
    unauthorized: "控制權限驗證失敗",
    response_timeout: "回覆逾時，無法確認是否執行",
    mode_not_confirmed: "尚未由遙測確認模式變更",
    ground_degraded: "Ground 服務異常，暫停控制",
  };
  return error ? (map[error] ?? error) : "請查看詳細紀錄";
}
export async function groundFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/ground/${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
    signal: init?.signal ?? AbortSignal.timeout(12000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(explain(data.error));
  return data;
}

// Validate network envelopes before placing them in render state.
export function validSnapshot(value: unknown): value is Snapshot {
  const s = value as Snapshot | null;
  return !!s && typeof s.uav_id === "string" && typeof s.route === "string" && typeof s.state === "string" &&
    (s.data === null || (typeof s.data === "object" && !Array.isArray(s.data))) &&
    (s.age_s === null || (typeof s.age_s === "number" && Number.isFinite(s.age_s) && s.age_s >= 0));
}
export function validUav(value: unknown): value is Uav {
  const u = value as Uav | null;
  return !!u && typeof u.uav_id === "string" && typeof u.bridge_state === "string" &&
    typeof u.writes_enabled === "boolean" && validSnapshot(u.telemetry) && u.telemetry.uav_id === u.uav_id;
}
export function validCommand(value: unknown): value is Command {
  const c = value as Command | null;
  return !!c && typeof c.id === "string" && typeof c.uav_id === "string" && typeof c.state === "string" &&
    typeof c.updated_at === "string" && typeof c.created_at === "string";
}
