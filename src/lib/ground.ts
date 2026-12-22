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
  });
  const data = await response.json();
  if (!response.ok) throw new Error(explain(data.error));
  return data;
}
