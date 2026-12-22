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
  const historySession = useRef<string | null>(null);
  const live = useRef(false),
    session = useRef<string | null>(null),
    active = useRef(true),
    selected = useRef(selectedId);
  selected.current = selectedId;
  const mergeCommand = useCallback(
    (c: Command) =>
      setCommands((prev) =>
        [c, ...prev.filter((x) => x.id !== c.id)].slice(0, 200),
      ),
    [],
  );
  const select = useCallback((id: string) => {
    setSelected(id);
    sessionStorage.setItem("sar-selected-uav", id);
  }, []);
  const refresh = useCallback(async () => {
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
      setSelected(
        (prev) =>
          prev ??
          (sessionStorage.getItem("sar-selected-uav") &&
          fleet.uavs.some(
            (u) => u.uav_id === sessionStorage.getItem("sar-selected-uav"),
          )
            ? sessionStorage.getItem("sar-selected-uav")
            : (fleet.uavs[0]?.uav_id ?? null)),
      );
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
              if (active.current)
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
    }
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
            const s = stamped(e.snapshot);
            setSnapshots((prev) => ({
              ...prev,
              [`${e.uav_id}/${e.route}`]: s,
            }));
            setUavs((prev) =>
              prev.map((u) =>
                u.uav_id !== e.uav_id
                  ? u
                  : e.route === "telemetry"
                    ? { ...u, telemetry: s }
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
          } else if (e.command) {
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
        `api/uavs/${encodeURIComponent(id)}/${path}`,
        { method: "POST", body: JSON.stringify(body) },
      );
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
