"use client";
import {Localize, LanguageProvider, LanguageSwitch, useLanguage} from "./Language";
import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Target,
  Video,
  ScrollText,
  Settings,
  Plane,
  ChevronLeft,
  ChevronRight,
  Radio,
  Clock3,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
  Navigation,
  MapPin,
  Battery,
  Activity,
  ShieldCheck,
  X,
  Trash2,
  RotateCcw,
  Download,
} from "lucide-react";
import {
  GroundFleetProvider,
  useGroundFleet,
} from "../../../hooks/useGroundFleet";
import {
  Uav,
  Command,
  label,
  fresh,
  health,
  numeric,
  age,
  stateLabels,
  terminal,
  explain,
  groundFetch,
} from "../../../lib/ground";
import {GroundTools, LlmAvailability, GroundDiagnostics, StartMissionButton} from "./GroundTools";
import {flightRejections} from "../../../lib/flightFeedback";
import type { DraftPoint } from "./FleetMap";
const FleetMap = dynamic(() => import("./FleetMap").then((m) => m.FleetMap), {
  ssr: false,
  loading: () => <Localize><div className="fleet-panel map-loading">地圖載入中…</div></Localize>,
});
type Page = "dashboard" | "mission" | "logs" | "settings" | "camera";
type Action = {
  uav: string;
  title: string;
  description: string;
  path: string;
  body: unknown;
};
const nav = [
  { href: "/", icon: LayoutDashboard, en: "Dashboard", zh: "任務總覽" },
  { href: "/mission", icon: Target, en: "Mission", zh: "任務規劃" },
  { href: "/camera", icon: Video, en: "Camera", zh: "即時影像" },
  { href: "/logs", icon: ScrollText, en: "Flight Logs", zh: "操作紀錄" },
  { href: "/settings", icon: Settings, en: "Settings", zh: "系統設定" },
];
function fmt(value: number | null, unit = "") {
  return value == null
    ? "—"
    : `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`;
}
function when(value?: string) {
  return value
    ? new Date(value).toLocaleTimeString("zh-TW", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";
}
function toolName(c: Command) {
  const a = c.body?.ApplyTool as { tool_name?: string } | undefined;
  const names: Record<string, string> = {
    arm:"解鎖",disarm:"上鎖",takeoff:"起飛",start_mission:"開始任務",set_current_waypoint:"設定目前航點",goto_location:"前往指定座標",land:"降落",pause:"暫停任務",resume:"繼續任務",
    set_mode_guided: "切換 GUIDED",
    set_mode_auto: "切換 AUTO",
    loiter: "定點懸停",
    return_to_home: "返航",
  };
  return (
    names[a?.tool_name ?? ""] ??
    {
      mission_upload: "上傳任務",
      mission_clear: "清除機上任務",
      logs_clear: "清除日誌",
    }[c.route] ??
    a?.tool_name ??
    c.route
  );
}
function Badge({
  tone = "muted",
  children,
}: {
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <Localize><span className={`fleet-badge ${tone}`}>
      <i />
      {children}
    </span></Localize>
  );
}
function Panel({
  title,
  sub,
  children,
  className = "",
  right,
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
  className?: string;
  right?: React.ReactNode;
}) {
  return (
    <Localize><section className={`fleet-panel ${className}`}>
      <header>
        <h2>
          {title}
          {sub && <span>{sub}</span>}
        </h2>
        {right}
      </header>
      {children}
    </section></Localize>
  );
}
export function FleetLayout({ page = "dashboard" }: { page?: Page }) {
  return (
    <Localize><LanguageProvider><GroundFleetProvider>
      <Workspace page={page} />
    </GroundFleetProvider></LanguageProvider></Localize>
  );
}
function Workspace({ page }: { page: Page }) {
 const {language}=useLanguage();
  const fleet = useGroundFleet(),
    {
      uavs,
      selectedId,
      select,
      connected,
      error,
      channel,
      commands,
      control,
      now,
    } = fleet;
  const selected = uavs.find((u) => u.uav_id === selectedId);
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false),
    [action, setAction] = useState<Action | null>(null),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState<string | null>(null),
    [notice, setNotice] = useState<{
      uav: string;
      text: string;
      id?: string;
    } | null>(null),
    [details, setDetails] = useState<Command | null>(null),
    [notes, setNotes] = useState("");
  const [missionTakeoffAlt,setMissionTakeoffAlt]=useState(20),[missionRtl,setMissionRtl]=useState(true);
  const [drafts, setDrafts] = useState<Record<string, DraftPoint[]>>({}),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    setAction(null);
    setActionError(null);
    setEditing(false);
  }, [selectedId]);
  const currentJobs = commands.filter((c) => c.uav_id === selectedId),
    uncertain = currentJobs.find((c) => c.state === "UNKNOWN" && !c.resolution);
  const pending = currentJobs.some((c) => !terminal.has(c.state));
  const missionSnapshot=fleet.snapshots[`${selectedId}/mission`];
  const hasMission=missionSnapshot?.state==="fresh"&&Array.isArray(missionSnapshot.data?.waypoints)&&missionSnapshot.data.waypoints.length>0;
  const canControl =
    connected &&
    control &&
    !!selected &&
    fresh(selected) &&
    selected.writes_enabled &&
    !uncertain &&
    !pending;
  const disabledReason = !connected
    ? "Ground 連線中斷"
    : !control
      ? "Ground 目前為唯讀模式"
      : !selected
        ? "請先選擇 UAV"
        : !fresh(selected)
          ? "需要最新有效遙測"
          : !selected.writes_enabled
            ? "此 UAV 未開啟控制權限"
            : uncertain
              ? "先確認上一筆操作結果"
              : pending
                ? "此 UAV 的操作尚未完成"
                : null;
  const online = uavs.filter(fresh).length,
    alerts = uavs.filter(
      (u) =>
        !fresh(u) ||
        commands.some(
          (c) =>
            c.uav_id === u.uav_id && c.state === "UNKNOWN" && !c.resolution,
        ),
    ).length,
    simulated = uavs.some((u) => u.telemetry.data?.simulated === true);
  const draft = selectedId ? (drafts[selectedId] ?? []) : [];
  const [draftsLoaded, setDraftsLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = JSON.parse(
        localStorage.getItem("sar-mission-drafts-v1") ?? "{}",
      );
      if (raw && typeof raw === "object") {
        const valid: Record<string, DraftPoint[]> = {};
        Object.entries(raw).forEach(([id, value]) => {
          if (Array.isArray(value))
            valid[id] = value.filter(
              (p) =>
                p &&
                typeof p.id === "string" &&
                Number.isFinite(p.lat) &&
                Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 &&
                Number.isFinite(p.alt),
            );
        });
        setDrafts(valid);
      }
    } catch {}
    setDraftsLoaded(true);
  }, []);
  useEffect(() => {
    if (draftsLoaded) {
      try { localStorage.setItem("sar-mission-drafts-v1", JSON.stringify(drafts)); } catch { /* storage may be unavailable; draft remains in memory */ }
    }
  }, [drafts, draftsLoaded]);
  function ask(title: string, description: string, p: string, body: unknown) {
    if (selectedId) {
      setAction({ uav: selectedId, title, description, path: p, body });
      setActionError(null);
    }
  }
  async function confirm() {
    if (!action) return;
    const target = action;
    setBusy(true);
    setActionError(null);
    try {
      const c = await fleet.submit(target.uav, target.path, target.body);
      setNotice({
        uav: target.uav,
        id: c.id,
        text: `${toolName(c)}已提交，等待 Ground 確認結果`,
      });
      setAction(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "操作提交失敗");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!action && !details) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>(".fleet-modal");
    const controls = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a,input,textarea,select,summary,[tabindex="0"]',
        ) ?? [],
      );
    controls()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setAction(null);
        setDetails(null);
      }
      if (e.key === "Tab") {
        const items = controls();
        if (!items.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [action, details, busy]);
  useEffect(() => {
    if (!details) return;
    const latest = commands.find((c) => c.id === details.id);
    if (
      latest &&
      (latest.updated_at !== details.updated_at ||
        latest.state !== details.state)
    )
      setDetails(latest);
  }, [commands, details]);
  const noticeJob = notice?.id
    ? commands.find((c) => c.id === notice.id)
    : null;
  const title = {
    dashboard: "任務總覽",
    mission: "任務規劃",
    logs: "操作紀錄",
    settings: "系統設定",
    camera: "即時影像",
  }[page];
  return (
    <Localize><div className={`fleet-root ${language === "en" ? "language-en" : "language-zh"}`}>
      <aside className={`fleet-sidebar ${collapsed ? "collapsed" : ""}`}>
        <Link href="/" className="fleet-brand">
          <span>
            <Plane size={20} />
          </span>
          {!collapsed && (
            <strong>
              SAR CONTROL<small>SEARCH & RESCUE</small>
            </strong>
          )}
        </Link>
        <div className="sidebar-section">
          {!collapsed ? "MISSION WORKSPACE" : "SAR"}
        </div>
        <nav>
          {nav.map((n) => {
            const Icon = n.icon;
            const active =
              n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                href={n.href}
                key={n.href}
                className={active ? "active" : ""}
                title={n.zh}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={18} />
                {!collapsed && (
                  <span>
                    {n.en}
                    <small>{n.zh}</small>
                  </span>
                )}
                {!collapsed && active && <ChevronRight size={14} />}
              </Link>
            );
          })}
        </nav>
        {!collapsed && (
          <div className="sidebar-system">
            <Radio size={16} />
            <div>
              GROUND STATION
              <small>{connected ? "地面站服務已連線" : "等待地面站服務"}</small>
            </div>
            <i className={`dot ${connected ? "good" : "danger"}`} />
          </div>
        )}
        <button
          className="sidebar-collapse"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "展開導覽" : "收合導覽"}
        >
          <ChevronLeft size={15} />
          {!collapsed && "收合導覽"}
        </button>
      </aside>
      <div className="fleet-workspace">
        <header className="fleet-navbar">
          <div className="breadcrumbs">
            Mission Control <ChevronRight size={12} />
            <strong>{title}</strong>
          </div>
          <div className="navbar-state">
            {selected?.transport === "native_dds_v2" && <span className="ground-link"><Radio size={12} /> DDS v2</span>}
<LanguageSwitch />
            <span>
              <i className={`dot ${connected ? "good" : "danger"}`} />
              {connected ? "Ground 已連線" : "Ground 離線"}
            </span>
            <span className="channel">
              <Radio size={12} />
              {channel}
            </span>
            <span className="clock">
              {now
                ? new Date(now).toLocaleTimeString("zh-TW", { hour12: false })
                : "--:--:--"}
            </span>
            <span className="operator">OP</span>
          </div>
        </header>
        <nav className="mobile-nav">
          {nav.map((n) => (
            <Link
              href={n.href}
              key={n.href}
              aria-current={path === n.href ? "page" : undefined}
            >
              {n.zh}
            </Link>
          ))}
        </nav>
        <main className="fleet-main">
          <div className="fleet-heading">
            <div>
              <div className="eyebrow">SEARCH & RESCUE OPERATIONS</div>
              <h1>
                {title}
                <span>
                  {page === "dashboard"
                    ? "Mission Control"
                    : nav.find((n) => n.href !== "/" && path.startsWith(n.href))
                        ?.en}
                </span>
              </h1>
              <p>
                {page === "dashboard"
                  ? "用自然語言指派任務，即時掌握機隊執行狀態。"
                  : "所有資料與操作皆依目前選取的 UAV 分開管理。"}
              </p>
            </div>
            <div className="fleet-totals">
              <div>
                <strong>
                  {String(online).padStart(2, "0")}
                  <small> / {String(uavs.length).padStart(2, "0")}</small>
                </strong>
                <span>資料正常</span>
              </div>
              <div>
                <strong className={alerts ? "warning" : ""}>
                  {String(alerts).padStart(2, "0")}
                </strong>
                <span>需要關注</span>
              </div>
              <div>
                <strong>
                  {commands.filter((c) => !terminal.has(c.state)).length}
                </strong>
                <span>操作進行中</span>
              </div>
            </div>
          </div>
          {simulated && (
            <div className="simulation-banner">
              <ShieldCheck size={14} />
              <span>本機模擬資料</span>
              <span>目前連接測試後端，非真實飛控。</span>
            </div>
          )}
          {!connected && (
            <div className="connection-banner" role="alert">
              <AlertTriangle size={17} />
              <div>
                <strong>Ground 連線中斷，暫停所有控制</strong>
                <span>
                  {error ?? "正在重新連線。"} · 以下僅保留最後已知資料。
                </span>
              </div>
              <button onClick={() => void fleet.refresh()}>重新連線</button>
            </div>
          )}
          {page === "dashboard" && <LlmAvailability />}
          <div
            className="fleet-selector"
            role="group"
            aria-label="選擇操作 UAV"
          >
            {uavs.length ? (
              uavs.map((u, i) => {
                const h = !connected
                    ? { text: "Ground 連線中斷", tone: "warning" }
                    : commands.some(
                          (c) =>
                            c.uav_id === u.uav_id &&
                            c.state === "UNKNOWN" &&
                            !c.resolution,
                        )
                      ? { text: "操作結果待確認", tone: "warning" }
                      : health(u),
                  isSelected = u.uav_id === selectedId,
                  d = u.telemetry.data,
                  battery = numeric(d, "battery_remaining_pct");
                return (
                  <button
                    key={u.uav_id}
                    onClick={() => select(u.uav_id)}
                    aria-pressed={isSelected}
                    className={`uav-choice ${isSelected ? "active" : ""} ${i % 2 ? "blue" : "green"}`}
                  >
                    <span className="uav-symbol">
                      <Plane size={24} />
                      <b>{i + 1}</b>
                    </span>
                    <div>
                      <span className="uav-choice-name">
                        {label(u.uav_id)}
                        {isSelected && <small>目前選取</small>}
                      </span>
                      <span className="uav-choice-desc">
                        {d?.mode ? String(d.mode) : "模式未知"}
                        <i />{" "}
                        {d?.armed === true
                          ? "已解鎖"
                          : d?.armed === false
                            ? "未解鎖"
                            : "解鎖狀態未知"}
                      </span>
                    </div>
                    <div className="uav-choice-state">
                      <Badge tone={h.tone}>{h.text}</Badge>
                      <small>
                        <Battery size={12} />
                        {battery == null ? "電量未提供" : `${battery}%`}
                      </small>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="fleet-empty">
                {connected ? "Ground 尚未設定 UAV" : "等待 Ground 載入機隊…"}
              </div>
            )}
          </div>
          {notice && (
            <div
              className={`notice ${noticeJob && ["FAILED", "UNKNOWN", "REJECTED"].includes(noticeJob.state) ? "warning" : ""}`}
              role="status"
            >
              {noticeJob?.state === "SUCCEEDED" ? (
                <CheckCircle2 size={15} />
              ) : noticeJob &&
                ["FAILED", "UNKNOWN", "REJECTED"].includes(noticeJob.state) ? (
                <AlertTriangle size={15} />
              ) : (
                <Clock3 size={15} />
              )}
              <span>
                <b>{label(notice.uav)}</b> ·{" "}
                {noticeJob
                  ? `${toolName(noticeJob)} · ${stateLabels[noticeJob.state] ?? noticeJob.state}`
                  : notice.text}
              </span>
              <button aria-label="關閉提示" onClick={() => setNotice(null)}>
                <X size={14} />
              </button>
            </div>
          )}
          {uncertain && (
            <div className="connection-banner unknown-banner" role="alert">
              <AlertTriangle size={18} />
              <div>
                <strong>{label(uncertain.uav_id)} 有操作結果待確認</strong>
                <span>
                  請核對機體與飛行狀態。系統不會自動重送，也不會切換控制目標。
                </span>
              </div>
              <button
                onClick={() => {
                  setDetails(uncertain);
                  setNotes("");
                }}
              >
                查看並記錄查驗
              </button>
            </div>
          )}
          {page === "dashboard" && (
            <>
              <div className="dashboard-top">
                <div className="control-column">
                  <Panel
                    title="Mission Command"
                    sub="機體操作"
                    right={
                      <Badge tone={fresh(selected) ? "good" : "muted"}>
                        {selected ? label(selected.uav_id) : "未選取"}
                      </Badge>
                    }
                  >
                    <div className="control-body">
                      <div className="target-summary">
                        <div className="target-mark">
                          <Target size={20} />
                        </div>
                        <div>
                          <small>本次操作對象</small>
                          <h3>
                            {selected ? label(selected.uav_id) : "請選擇 UAV"}
                          </h3>
                        </div>
                        <span className="target-state">
                          {selected?.telemetry.data?.mode
                            ? String(selected.telemetry.data.mode)
                            : "—"}
                        </span>
                      </div>
                      <p className="control-help">
                        只會對此機體送出指令，其他 UAV 不受影響。
                      </p>
                      <GroundTools key={selectedId} ask={ask} enabled={canControl} />
                      <button
                        className="action-main"
                        disabled={!canControl}
                        onClick={() =>
                          ask(
                            "定點懸停",
                            "將所選機體切換至 LOITER。請先確認當前位置與飛行狀態。",
                            "mode",
                            { mode: "LOITER" },
                          )
                        }
                      >
                        <Navigation size={16} />
                        定點懸停 <span>LOITER</span>
                      </button>
                      <div className="action-pair">
                        <button
                          disabled={!canControl}
                          onClick={() =>
                            ask(
                              "切換引導模式",
                              "將所選機體切換至 GUIDED。",
                              "mode",
                              { mode: "GUIDED" },
                            )
                          }
                        >
                          引導模式 <span>GUIDED</span>
                        </button>
                        <button
                          disabled={!canControl||!hasMission}
                          title={!hasMission?"AUTO／開始任務需要已載入的有效機上任務。":undefined}
                          onClick={() =>
                            ask(
                              "切換自動模式",
                              "AUTO 可能開始執行機上任務，請核對已上傳的航點。",
                              "mode",
                              { mode: "AUTO" },
                            )
                          }
                        >
                          自動任務 <span>AUTO</span>
                        </button>
                      </div>
                      <button
                        className="action-return"
                        disabled={!canControl||selected?.telemetry.data?.armed!==true}
                        title={selected?.telemetry.data?.armed!==true?"返航與降落需要機體已解鎖。":undefined}
                        onClick={() =>
                          ask(
                            "返航",
                            "要求此機體返航。請確認返航點及航路；此操作須由飛控回覆結果。",
                            "commands",
                            { tool: "return_to_home", params: {} },
                          )
                        }
                      >
                        <RotateCcw size={14} />
                        返航<span>RTL</span>
                      </button>
                      <div className="control-note">
                        <ShieldCheck size={13} />
                        {disabledReason ?? "指令送出前將再次確認目標機體"}
                      </div>
                    </div>
                  </Panel>
                  <Attention selected={selected} />
                </div>
                <div className="situational-column">
                  <FleetMap />
                  <Telemetry selected={selected} />
                </div>
              </div>
              <div className="dashboard-bottom">
                <MissionSummary selected={selected} />
                <History
                  jobs={currentJobs}
                  onDetail={(c) => {
                    setDetails(c);
                    setNotes("");
                  }}
                />
              </div>
              <GroundDiagnostics key={selectedId} />
            </>
          )}
          {page === "mission" && (
            <div className="mission-workspace">
              <FleetMap
                draft={draft}
                editing={editing}
                onPoint={(lat, lng) => {
                  if (selectedId)
                    setDrafts((p) => ({
                      ...p,
                      [selectedId]: [
                        ...(p[selectedId] ?? []),
                        { id: crypto.randomUUID(), lat, lng, alt: 20 },
                      ],
                    }));
                }}
              />
              <Panel
                title="Mission Planner"
                sub={selected ? label(selected.uav_id) : "未選取"}
              >
                <div className="mission-editor">
                  <p>草稿依機體分開保存。切換 UAV 不會混用航點。</p>
                  <button
                    className={editing ? "action-main" : "outline-button"}
                    onClick={() => setEditing((v) => !v)}
                  >
                    <MapPin size={14} />
                    {editing ? "完成地圖選點" : "在地圖上新增航點"}
                  </button>
                  <div className="waypoint-list">
                    {draft.length ? (
                      draft.map((p, i) => (
                        <div className="waypoint" key={p.id}>
                          <b>{i + 1}</b>
                          <span>
                            {p.lat.toFixed(5)}
                            <small>{p.lng.toFixed(5)}</small>
                          </span>
                          <label>
                            高度 m
                            <input
                              type="number"
                              min="2"
                              max="120"
                              value={p.alt}
                              onChange={(e) => {
                                if (selectedId)
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [selectedId]: draft.map((x) =>
                                      x.id === p.id
                                        ? { ...x, alt: Number(e.target.value) }
                                        : x,
                                    ),
                                  }));
                              }}
                            />
                          </label>
                          <button
                            aria-label={`刪除航點 ${i + 1}`}
                            onClick={() => {
                              if (selectedId)
                                setDrafts((prev) => ({
                                  ...prev,
                                  [selectedId]: draft.filter(
                                    (x) => x.id !== p.id,
                                  ),
                                }));
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="empty-state">
                        <MapPin size={28} />
                        <strong>尚未新增航點</strong>
                        <span>點選「在地圖上新增航點」開始規劃。</span>
                      </div>
                    )}
                  </div>
                  <div className="mission-options"><label>任務起飛高度 m<input aria-label="任務起飛高度" type="number" min="2" max="120" value={missionTakeoffAlt} onChange={e=>setMissionTakeoffAlt(Number(e.target.value))}/></label><label><input type="checkbox" checked={missionRtl} onChange={e=>setMissionRtl(e.target.checked)}/>任務結尾返航</label><p>ArduCopter 任務包含起飛指令；上傳不會立即起飛或啟動 AUTO。</p></div>
                  <button
                    className="action-main"
                    disabled={
                      !canControl ||
                      !draft.length || !Number.isFinite(missionTakeoffAlt) || missionTakeoffAlt<2 || missionTakeoffAlt>120 ||
                      draft.some(
                        (p) =>
                          !Number.isFinite(p.alt) || p.alt < 2 || p.alt > 120,
                      )
                    }
                    onClick={() =>
                      ask(
                        "上傳任務",
                        `將 ${draft.length} 個航點上傳至 ${label(selectedId!)}，不會立即啟動任務。`,
                        "mission/upload",
                        {
                          include_takeoff: true,
                          takeoff_alt_m: missionTakeoffAlt,
                          include_rtl: missionRtl,
                          waypoints: draft.map((p) => ({
                            lat_deg: p.lat,
                            lon_deg: p.lng,
                            alt_m: p.alt,
                          })),
                        },
                      )
                    }
                  >
                    上傳至 {selected ? label(selected.uav_id) : "UAV"}{" "}
                    <ArrowUpRight size={15} />
                  </button>
                  <button
                    className="outline-button"
                    disabled={!canControl}
                    onClick={() =>
                      ask(
                        "清除機上任務",
                        "只清除此 UAV 已上傳的任務，不會刪除本地規劃草稿。",
                        "mission/clear",
                        {},
                      )
                    }
                  >
                    清除機上任務
                  </button>
                  <StartMissionButton ask={ask} enabled={canControl}/>
                  <small className="subtle">
                    {disabledReason ??
                      "上傳成功請以操作紀錄與機上任務快照核對。"}
                  </small>
                </div>
              </Panel>
            </div>
          )}
          {page === "logs" && (
            <Logs canControl={canControl} onClear={target=>ask("清除日誌","清除此機體指定類別的日誌，不會刪除 Ground 命令帳本。","logs/clear",{target})}
              onDetail={(c) => {
                setDetails(c);
                setNotes("");
              }}
            />
          )}
          {page === "settings" && <GroundDiagnostics key={selectedId} />}
          {page === "settings" && (
            <Panel title="Settings" sub="連線與操作偏好">
              <div className="settings-body">
                <h3>Ground Server</h3>
                <dl>
                  <dt>服務狀態</dt>
                  <dd>{connected ? "已連線" : "離線"}</dd>
                  <dt>更新方式</dt>
                  <dd>{channel}</dd>
                  <dt>控制權限</dt>
                  <dd>{control ? "Ground 已開啟控制" : "唯讀模式"}</dd>
                  <dt>機隊數量</dt>
                  <dd>{uavs.length} 台</dd>
                </dl>
                <p>
                  控制目標依 UAV ID
                  明確指定。斷線、資料過期與結果待確認時，控制會暫停；畫面不會自動切換到其他機體。
                </p>
                <h3>資料說明</h3>
                <p>
                  「資料正常」代表遙測仍在更新，不等同於已起飛。未提供的感測欄位以
                  — 顯示，不會以零代替。
                </p>
              </div>
            </Panel>
          )}
          {page === "camera" && (
            <Panel title="Camera" sub={selected ? label(selected.uav_id) : ""}>
              <div className="empty-state camera-empty">
                <Video size={40} />
                <h3>多機影像尚未接入</h3>
                <span>目前提供機隊遙測與控制，不顯示未連線的影像。</span>
                <Link href="/">
                  返回任務總覽 <ArrowUpRight size={14} />
                </Link>
              </div>
            </Panel>
          )}
          <footer className="fleet-footer">
            <span>
              <i className={`dot ${connected ? "good" : "danger"}`} />
              {connected ? "Ground Server" : "Ground 離線"} · {channel}
            </span>
            <span>
              控制目標：{selected ? label(selected.uav_id) : "未選取"}
              <i />
              各機資料與操作獨立
            </span>
          </footer>
        </main>
      </div>
      {action && (
        <div
          className="modal-backdrop"
          onClick={() => !busy && setAction(null)}
        >
          <section
            className="fleet-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-icon">
              <Target size={26} />
            </div>
            <h2 id="confirm-title">確認{action.title}</h2>
            <p className="confirm-target">
              操作對象 <strong>{label(action.uav)}</strong>
            </p>
            <p>{action.description}</p>
            {action.path==="commands"&&["start_mission","takeoff"].includes((action.body as {tool?:string})?.tool??"")&&selected?.telemetry.data?.armed!==true&&<p role="alert" className="error-text">機體目前未解鎖，無法確認啟動；請取消後重新確認狀態。</p>}
            <div className="confirm-isolation">
              <ShieldCheck size={15} />
              指令只會送至 {label(action.uav)}，不會廣播給其他機體。
            </div>
            {actionError && (
              <p role="alert" className="error-text">
                {actionError}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="outline-button"
                disabled={busy}
                onClick={() => setAction(null)}
              >
                取消
              </button>
              <button
                className="action-main"
                disabled={busy || action.uav !== selectedId || (action.path==="commands"&&["start_mission","takeoff"].includes((action.body as {tool?:string})?.tool??"")&&selected?.telemetry.data?.armed!==true) || (action.path.startsWith("@cancel/") ? !connected || !control : !canControl)}
                onClick={() => void confirm()}
              >
                {busy ? "提交中…" : `確認送至 ${label(action.uav)}`}
              </button>
            </div>
          </section>
        </div>
      )}
      {details && (
        <div className="modal-backdrop" onClick={() => setDetails(null)}>
          <section
            className="fleet-modal detail-modal"
            role="dialog"
            aria-modal="true"
            aria-label="操作詳細紀錄"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="關閉詳細紀錄"
              onClick={() => setDetails(null)}
            >
              <X size={18} />
            </button>
            <h2>
              {label(details.uav_id)} · {toolName(details)}
            </h2>
            <Badge
              tone={
                details.state === "SUCCEEDED"
                  ? "good"
                  : details.state === "UNKNOWN"
                    ? "warning"
                    : "muted"
              }
            >
              {stateLabels[details.state] ?? details.state}
            </Badge>
            <p>
              {details.error
                ? explain(details.error)
                : "操作狀態與 Ground 紀錄一致。"}
            </p>
            {details.state==="FAILED"&&<div className="flight-feedback"><strong>飛控檢查訊息</strong>{flightRejections(details,fleet.snapshots[`${details.uav_id}/logs`]).map((reason,i)=><p key={i}><code>{reason}</code></p>)}<p data-no-translate>{String(details.gateway_result?.drone_error??details.error??"")}</p></div>}
            {details.state==="QUEUED"&&<button className="outline-button" disabled={!connected||!control||details.uav_id!==selectedId} onClick={()=>{const c=details;setDetails(null);ask("取消排隊命令","只取消此筆尚未派送的命令，不會停止已派送的動作。",`@cancel/${c.id}`,{});}}>取消排隊命令</button>}
            <p>飛控接受命令不等於飛行動作已完成；請同時核對最新遙測。</p>
            <dl className="detail-meta">
              <dt>請求 ID</dt>
              <dd>{details.id}</dd>
              <dt>更新時間</dt>
              <dd>{when(details.updated_at)}</dd>
            </dl>
            {details.state === "UNKNOWN" && !details.resolution && (
              <div className="resolve-box">
                <strong>記錄人工查驗結果</strong>
                <p>
                  請先核對機體狀態。此操作只留下紀錄並解除待確認限制，不會重送命令或將結果改為成功。
                </p>
                <textarea
                  aria-label="人工查驗結果"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="例如：已核對 UAV 01 目前為 LOITER，未再次送出指令。"
                />
                <button
                  className="outline-button"
                  disabled={
                    !fleet.control || !fleet.connected || !notes.trim() ||
                    !fresh(uavs.find((u) => u.uav_id === details.uav_id)) ||
                    busy
                  }
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const c = await groundFetch<Command>(
                        `api/commands/${details.id}/resolve`,
                        {
                          method: "POST",
                          body: JSON.stringify({ note: notes }),
                        },
                      );
                      setDetails(c);
                      void fleet.refresh();
                      setActionError(null);
                    } catch (e) {
                      setActionError(
                        e instanceof Error ? e.message : "無法儲存",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  儲存 {label(details.uav_id)} 查驗紀錄
                </button>
                {actionError && <p className="error-text">{actionError}</p>}
              </div>
            )}
            <details>
              <summary>詳細結果</summary>
              <pre>
                {JSON.stringify(details.gateway_result ?? details, null, 2)}
              </pre>
            </details>
          </section>
        </div>
      )}
    </div></Localize>
  );
}
function Attention({ selected }: { selected?: Uav }) {
  const { uavs, connected, commands, select } = useGroundFleet();
  const issues = uavs.filter((u) => !fresh(u));
  const unknown = commands.filter(
    (c) => c.state === "UNKNOWN" && !c.resolution,
  );
  return (
    <Localize><Panel title="Attention" sub="機隊關注">
      <div className="attention-body">
        {!connected ? (
          <div className="attention-item warning">
            <AlertTriangle size={16} />
            <div>
              <strong>地面站連線中斷</strong>
              <span>暫停控制並確認服務狀態。</span>
            </div>
          </div>
        ) : issues.length ? (
          issues.map((u) => (
            <div key={u.uav_id} className="attention-item warning">
              <AlertTriangle size={16} />
              <div>
                <strong>
                  {label(u.uav_id)} · {health(u).text}
                </strong>
                <span>保留最後已知資料，控制已暫停。</span>
              </div>
            </div>
          ))
        ) : (
          <div className="attention-item good">
            <CheckCircle2 size={17} />
            <div>
              <strong>目前沒有連線告警</strong>
              <span>所有已設定機體的遙測均持續更新。</span>
            </div>
          </div>
        )}
        {unknown.map((c) => (
          <div key={c.id} className="attention-item warning">
            <AlertTriangle size={16} />
            <div>
              <strong>{label(c.uav_id)} · 操作結果待確認</strong>
              <button className="panel-link" onClick={() => select(c.uav_id)}>
                查看此機體 →
              </button>
            </div>
          </div>
        ))}
        <p className="attention-foot">
          {selected ? label(selected.uav_id) : "UAV"}{" "}
          的操作結果可於右下方紀錄查看。
        </p>
      </div>
    </Panel></Localize>
  );
}
function Telemetry({ selected }: { selected?: Uav }) {
  const d = selected?.telemetry.data;
  const a = age(selected?.telemetry);
  const metrics = [
    ["相對高度", fmt(numeric(d, "alt_rel_m"), " m")],
    ["地速", fmt(numeric(d, "groundspeed_m_s"), " m/s")],
    ["電量", fmt(numeric(d, "battery_remaining_pct"), "%")],
    ["航向", fmt(numeric(d, "heading_deg"), "°")],
    ["GPS 衛星", fmt(numeric(d, "gps_sats"))],
    ["飛行模式", d?.mode ? String(d.mode) : "—"],
  ];
  return (
    <Localize><Panel title="HUD / Telemetry" sub={selected ? label(selected.uav_id) : ""}>
      <div className="telemetry-grid">
        {metrics.map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="panel-caption">
        <Clock3 size={12} />
        {a == null ? "尚無有效遙測" : `${Math.floor(a)} 秒前更新`}
        {selected && !fresh(selected) && <b>最後已知資料</b>}
      </div>
    </Panel></Localize>
  );
}
function MissionSummary({ selected }: { selected?: Uav }) {
  const { snapshots } = useGroundFleet();
  const mission = selected ? snapshots[`${selected.uav_id}/mission`] : null;
  const rawPoints = mission?.data?.waypoints;
  const points = Array.isArray(rawPoints)
    ? rawPoints.filter(
        (
          p,
        ): p is {
          seq?: number;
          lat_deg: number;
          lon_deg: number;
          alt_m: number;
        } =>
          !!p &&
          typeof p === "object" &&
          Number.isFinite(p.lat_deg) &&
          Number.isFinite(p.lon_deg) &&
          Number.isFinite(p.alt_m),
      )
    : [];
  return (
    <Localize><Panel
      title="Mission Overview"
      sub="機上任務"
      right={
        <Link href="/mission" className="panel-link">
          前往規劃 <ArrowUpRight size={12} />
        </Link>
      }
    >
      <div className="mission-summary-top">
        <span>
          <Target size={14} />
          {selected ? label(selected.uav_id) : "未選取"}
        </span>
        <Badge tone="muted">
          {mission?.state === "fresh"
            ? `${points?.length ?? 0} 個航點`
            : "等待任務資料"}
        </Badge>
      </div>
      {points?.length ? (
        <div className="mission-rows">
          {points.slice(0, 4).map((p, i) => (
            <div key={i}>
              <span className="waypoint-number">{i + 1}</span>
              <span>
                航點 {p.seq ?? i + 1}
                <small>
                  {p.lat_deg.toFixed(5)}, {p.lon_deg.toFixed(5)}
                </small>
              </span>
              <b>{p.alt_m} m</b>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state compact">
          <Target size={26} />
          <strong>
            {mission?.state === "fresh" ? "尚無機上任務" : "尚未取得機上任務"}
          </strong>
          <span>在任務規劃頁為各 UAV 分別設定航點。</span>
        </div>
      )}
    </Panel></Localize>
  );
}
function History({
  jobs,
  onDetail,
  limit = 5,
}: {
  jobs: Command[];
  onDetail: (c: Command) => void;
  limit?: number;
}) {
  return (
    <Localize><Panel
      title="Command History"
      sub="操作紀錄"
      right={
        <Link className="panel-link" href="/logs">
          全部 <ArrowUpRight size={12} />
        </Link>
      }
    >
      <div className="command-list">
        {jobs.length ? (
          jobs.slice(0, limit).map((c) => (
            <button
              key={c.id}
              className="command-row"
              onClick={() => onDetail(c)}
            >
              <span
                className={`command-indicator ${c.state === "SUCCEEDED" ? "good" : c.state === "UNKNOWN" ? "warning" : c.state === "FAILED" ? "danger" : "muted"}`}
              >
                <Activity size={14} />
              </span>
              <span>
                <strong>{toolName(c)}</strong>
                <small>
                  {label(c.uav_id)} · {when(c.created_at)}
                </small>
              </span>
              <span
                className={`command-status ${c.state === "SUCCEEDED" ? "good" : c.state === "UNKNOWN" ? "warning" : ""}`}
              >
                {stateLabels[c.state] ?? c.state}
              </span>
            </button>
          ))
        ) : (
          <div className="empty-state compact">
            <ScrollText size={26} />
            <strong>尚無操作紀錄</strong>
            <span>只顯示目前選取 UAV 的操作。</span>
          </div>
        )}
      </div>
    </Panel></Localize>
  );
}
function Logs({ onDetail, canControl, onClear }: { onDetail: (c: Command) => void; canControl:boolean; onClear:(target:string)=>void }) {
  const { selectedId, commands, events, snapshots } = useGroundFleet();
  const [all, setAll] = useState(false);
  const [lookup,setLookup]=useState(""),[lookupError,setLookupError]=useState("");
  const shown = commands.filter((c) => all || c.uav_id === selectedId);
  function exportLogs() {
    const csv = [
      "uav_id,command,state,time",
      ...shown.map((c) =>
        [c.uav_id, toolName(c), c.state, c.created_at]
          .map((v) => `"${v.replace(/"/g, '""')}"`)
          .join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "sar-commands.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Localize><>
      <form className="logs-toolbar command-lookup" onSubmit={async e=>{e.preventDefault();setLookupError("");try{onDetail(await groundFetch<Command>(`api/commands/${encodeURIComponent(lookup.trim())}`));}catch(error){setLookupError(error instanceof Error?error.message:String(error));}}}><label>以命令 ID 查詢<input aria-label="命令 ID" value={lookup} onChange={e=>setLookup(e.target.value)} required pattern="[a-fA-F0-9-]{36}"/></label><button className="outline-button" type="submit">查詢命令</button>{lookupError&&<span role="alert">{lookupError}</span>}</form>
      <div className="logs-toolbar">
        <div className="segmented">
          <button
            className={!all ? "active" : ""}
            onClick={() => setAll(false)}
          >
            目前機體
          </button>
          <button className={all ? "active" : ""} onClick={() => setAll(true)}>
            全部機體
          </button>
        </div>
        <button className="outline-button" onClick={exportLogs}>
          <Download size={14} />
          匯出操作紀錄
        </button>
      </div>
      <div className="logs-toolbar log-clear-controls"><span>清除所選機體日誌：</span>{[["all","全部日誌"],["flight","飛行日誌"],["mavlink","MAVLink 日誌"]].map(([target,text])=><button className="outline-button" key={target} disabled={!canControl} onClick={()=>onClear(target)}>{text}</button>)}</div>
      <div className="logs-grid">
        <History jobs={shown} onDetail={onDetail} limit={200} />
        <Panel title="Flight Logs" sub={selectedId?label(selectedId):""}><details className="settings-body"><summary>一般日誌快照</summary><pre>{JSON.stringify(snapshots[`${selectedId}/logs`]??{state:"no_data"},null,2)}</pre></details></Panel>
        <Panel title="Flight Events" sub="地面站事件">
          <div className="event-list">
            {events.length ? (
              events
                .filter(
                  (e) =>
                    all ||
                    e.uav_id === selectedId ||
                    e.command?.uav_id === selectedId,
                )
                .map((e, i) => (
                  <div key={i}>
                    <span>{when(e.time)}</span>
                    <strong>
                      {e.uav_id
                        ? label(e.uav_id)
                        : e.command
                          ? label(e.command.uav_id)
                          : "Ground"}
                    </strong>
                    <p>
                      {e.type === "uav_state"
                        ? `連線狀態：${e.bridge_state}`
                        : e.command
                          ? `${toolName(e.command)} · ${stateLabels[e.command.state] ?? e.command.state}`
                          : e.type}
                    </p>
                  </div>
                ))
            ) : (
              <div className="empty-state compact">
                <span>等待新的地面站事件</span>
              </div>
            )}
          </div>
        </Panel>
        <Panel
          title="Pixhawk / MAVLink"
          sub={selectedId ? label(selectedId) : ""}
        >
          <div className="event-list">
            {(
              (snapshots[`${selectedId}/mavlink_logs`]?.data?.entries ??
                []) as Array<{ ts_ms: number; msg_name: string; value: string }>
            )
              .slice(-30)
              .reverse()
              .map((e, i) => (
                <div key={i}>
                  <span>
                    {new Date(e.ts_ms).toLocaleTimeString("zh-TW", {
                      hour12: false,
                    })}
                  </span>
                  <strong>{e.msg_name}</strong>
                  <p>{e.value}</p>
                </div>
              ))}
            {!(
              (snapshots[`${selectedId}/mavlink_logs`]?.data?.entries ??
                []) as unknown[]
            ).length && (
              <div className="empty-state compact">
                <span>尚無 MAVLink 診斷訊息</span>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </></Localize>
  );
}
