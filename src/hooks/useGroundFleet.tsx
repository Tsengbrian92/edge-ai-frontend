"use client";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import {
  groundFetch,
  Snapshot,
  Uav,
  Command,
  GroundEvent,
  terminal,
  validUav, validSnapshot, validCommand,
} from "../lib/ground";

type FleetState = {
  uavs: Uav[];
  selectedId: string | null;
  select: (id: string) => void;
  commands: Command[];
  events: GroundEvent[];
  snapshots: Record<string, Snapshot>;
  connected: boolean;
  channel: string;
  error: string | null;
  control: boolean;
  now: number;
  submit: (id: string, path: string, body: unknown) => Promise<Command>;
  refresh: () => Promise<void>;
};
const Context = createContext<FleetState | null>(null);
function newerSnapshot(old: Snapshot | undefined, value: Snapshot): Snapshot {
  return old && old.session === value.session && (old.sequence ?? 0) > (value.sequence ?? 0) ? old : value;
}
const stamped = (s: Snapshot): Snapshot => ({ ...s, clientAt: Date.now() });
export function GroundFleetProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [uavs, setUavs] = useState<Uav[]>([]),
    [selectedId, setSelected] = useState<string | null>(null),
    [commands, setCommands] = useState<Command[]>([]),
    [events, setEvents] = useState<GroundEvent[]>([]),
    [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [connected, setConnected] = useState(false),
    [channel, setChannel] = useState("連線中"),
    [error, setError] = useState<string | null>(null),
    [control, setControl] = useState(false),
    [now, setNow] = useState(0);
  const refreshing = useRef(false);
  const historySession = useRef<string | null>(null);
  const live = useRef(false),
    session = useRef<string | null>(null),
    active = useRef(true),
    selected = useRef(selectedId);
  selected.current = selectedId;
  const mergeCommand = useCallback(
    (c: Command) =>
      setCommands((prev) =>
        [prev.find(x => x.id === c.id && x.updated_at > c.updated_at) ?? c, ...prev.filter((x) => x.id !== c.id)].slice(0, 200),
      ),
    [],
  );
  const select = useCallback((id: string) => {
    setSelected(id);
    try { sessionStorage.setItem("sar-selected-uav", id); } catch { /* selection remains usable without browser storage */ }
  }, []);
  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    const sessionAtStart = session.current;
    try {
      const [fleet, jobs, h] = await Promise.all([
        groundFetch<{ uavs: Uav[] }>("api/uavs"),
        groundFetch<{ commands: Command[] }>("api/commands"),
        groundFetch<{
          status: string;
          control_enabled?: boolean;
          server_session: string;
        }>("health"),
      ]);
      if (!active.current) return;
      if (session.current !== sessionAtStart && session.current !== h.server_session) return;
      if (!Array.isArray(fleet.uavs) || !fleet.uavs.every(validUav) || !Array.isArray(jobs.commands) || !jobs.commands.every(validCommand) || typeof h.server_session !== "string") throw new Error("Ground 回覆格式不正確");
      if (session.current && session.current !== h.server_session) {
        setSnapshots({});
        setEvents([]);
      }
      session.current = h.server_session;
      setUavs((prev) =>
        fleet.uavs.map((u) => {
          const old = prev.find((x) => x.uav_id === u.uav_id);
          const s = u.telemetry;
          const keep =
            old &&
            s.session === old.telemetry.session &&
            (s.sequence ?? 0) < (old.telemetry.sequence ?? 0);
          return { ...u, telemetry: keep ? old.telemetry : stamped(s) };
        }),
      );
      let stored: string | null = null;
      try { stored = sessionStorage.getItem("sar-selected-uav"); } catch {}
      setSelected(prev => prev ?? (fleet.uavs.some(u => u.uav_id === stored) ? stored : (fleet.uavs[0]?.uav_id ?? null)));
      setCommands((prev) => {
        const fetched = jobs.commands.map((c) => {
          const old = prev.find((x) => x.id === c.id);
          return old && old.updated_at > c.updated_at ? old : c;
        });
        return [
          ...fetched,
          ...prev.filter(
            (c) =>
              !fetched.some((x) => x.id === c.id) && !terminal.has(c.state),
          ),
        ].slice(0, 200);
      });
      setControl(h.control_enabled === true);
      setConnected(true);
      setError(null);
      if (!live.current) setChannel("HTTP 輪詢");
      if (historySession.current !== h.server_session) {
        historySession.current = h.server_session;
        try {
          const history = await groundFetch<{ events: GroundEvent[] }>(
            "api/events/history",
          );
          if (active.current)
            setEvents((prev) => {
              const merged = new Map<string, GroundEvent>();
              [...history.events, ...prev].forEach((e) =>
                merged.set(`${e.server_session}/${e.event_id}/${e.time}`, e),
              );
              return [...merged.values()]
                .sort((a, b) => (b.time ?? "").localeCompare(a.time ?? ""))
                .slice(0, 100);
            });
        } catch {
          historySession.current = null;
        }
      }
      const id = selected.current;
      if (id) {
        await Promise.all(
          ["mission", "logs", "mavlink_logs"].map(async (r) => {
            try {
              const s = await groundFetch<Snapshot>(
                `api/uavs/${encodeURIComponent(id)}/${r}`,
              );
              if (active.current && session.current === h.server_session && validSnapshot(s))
                setSnapshots((prev) => ({
                  ...prev,
                  [`${id}/${r}`]: stamped(s),
                }));
            } catch {
              /* independent panels keep their own last-known values */
            }
          }),
        );
      }
    } catch (e) {
      if (active.current) {
        setConnected(false);
        setError(e instanceof Error ? e.message : "Ground 無法連線");
        setChannel("連線中斷");
      }
    } finally { refreshing.current = false; }
  }, []);
  useEffect(() => {
    active.current = true;
    setNow(Date.now());
    void refresh();
    let busy = false;
    const timer = setInterval(() => {
      if (!busy) {
        busy = true;
        void refresh().finally(() => (busy = false));
      }
    }, 2000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      active.current = false;
      clearInterval(timer);
      clearInterval(clock);
    };
  }, [refresh]);
  useEffect(() => {
    void refresh();
  }, [selectedId, refresh]);
  useEffect(() => {
    let stopped = false,
      attempt = 0,
      socket: WebSocket | null = null,
      retry: ReturnType<typeof setTimeout> | null = null;
    function open() {
      if (stopped) return;
      const wsurl =
        process.env.NEXT_PUBLIC_GROUND_WS_URL ??
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:${attempt % 2 ? 3401 : 3400}/api/events`;
      socket = new WebSocket(wsurl);
      socket.onopen = () => {
        live.current = true;
        setChannel("即時連線");
        void refresh();
      };
      socket.onmessage = (m) => {
        try {
          const e = JSON.parse(m.data);
          if (e.type === "initial_state") {
            if (typeof e.server_session !== "string" || !Array.isArray(e.uavs) || !e.uavs.every(validUav)) return;
            if (session.current && session.current !== e.server_session) { setSnapshots({}); setEvents([]); setControl(false); }
            session.current = e.server_session;
            setUavs(
              e.uavs.map((u: Uav) => ({
                ...u,
                telemetry: stamped(u.telemetry),
              })),
            );
            return;
          }
          if (
            e.server_session &&
            session.current &&
            e.server_session !== session.current
          ) {
            void refresh();
            return;
          }
          if (e.type === "telemetry" || e.type === "snapshot") {
            if (!validSnapshot(e.snapshot) || e.snapshot.uav_id !== e.uav_id || e.snapshot.route !== e.route) return;
            const s = stamped(e.snapshot);
            setSnapshots((prev) => ({
              ...prev,
              [`${e.uav_id}/${e.route}`]: newerSnapshot(prev[`${e.uav_id}/${e.route}`], s),
            }));
            setUavs((prev) =>
              prev.map((u) =>
                u.uav_id !== e.uav_id
                  ? u
                  : e.route === "telemetry"
                    ? { ...u, telemetry: newerSnapshot(u.telemetry, s) }
                    : e.route === "status"
                      ? {
                          ...u,
                          gateway_state:
                            s.state === "fresh" ? "available" : s.state,
                        }
                      : u,
              ),
            );
          } else if (e.type === "uav_state") {
            if (typeof e.uav_id !== "string" || typeof e.bridge_state !== "string") return;
            setUavs((prev) =>
              prev.map((u) =>
                u.uav_id === e.uav_id
                  ? {
                      ...u,
                      bridge_state: e.bridge_state,
                      bridge_session: e.session,
                    }
                  : u,
              ),
            );
            setEvents((prev) => [e, ...prev].slice(0, 100));
          } else if (validCommand(e.command)) {
            mergeCommand(e.command);
            setEvents((prev) => [e, ...prev].slice(0, 100));
          }
        } catch {
          /* invalid event never replaces usable state */
        }
      };
      socket.onclose = () => {
        live.current = false;
        if (!stopped) {
          attempt++;
          setChannel("HTTP 輪詢");
          retry = setTimeout(open, 3000);
        }
      };
      socket.onerror = () => socket?.close();
    }
    open();
    return () => {
      stopped = true;
      live.current = false;
      if (retry) clearTimeout(retry);
      socket?.close();
    };
  }, [refresh, mergeCommand]);
  const submit = useCallback(
    async (id: string, path: string, body: unknown) => {
      const c = await groundFetch<Command>(
        path.startsWith("@cancel/") ? `api/commands/${encodeURIComponent(path.slice(8))}/cancel` : `api/uavs/${encodeURIComponent(id)}/${path}`,
        { method: "POST", body: JSON.stringify(body) },
      );
      if (!validCommand(c)) throw new Error("Ground 指令回覆格式不正確，請查驗操作紀錄，勿直接重送。");
      mergeCommand(c);
      void refresh();
      return c;
    },
    [refresh, mergeCommand],
  );
  return (
    <Context.Provider
      value={{
        uavs,
        selectedId,
        select,
        commands,
        events,
        snapshots,
        connected,
        channel,
        error,
        control,
        now,
        submit,
        refresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useGroundFleet() {
  const value = useContext(Context);
  if (!value) throw new Error("GroundFleetProvider missing");
  return value;
}
