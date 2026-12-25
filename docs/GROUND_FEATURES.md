# Ground Server dashboard coverage

This interface covers the **current Ground Server v0.1 API**, with explicit per-UAV selection. The active Ground service, UAV Bridges, Gateways and Telemetry processes are configured for the local SITL lab; keys remain outside source in the mode-0600 `~/code/ground-local/control-secrets.json`. No GitHub push was performed.

| Ground API | Interface |
|---|---|
| GET /health | Settings and expandable Ground diagnostics (health/errors/session/critical drops) |
| GET /api/uavs | Fleet cards, map and selection |
| GET /api/uavs/{id} | Selected-UAV diagnostics |
| GET /api/uavs/{id}/telemetry | HUD, arming state, diagnostics |
| GET /api/uavs/{id}/position | Position diagnostics; map normally uses telemetry coordinates |
| GET /api/uavs/{id}/status | Gateway status diagnostics |
| GET /api/uavs/{id}/mission | Onboard mission summary and diagnostics |
| GET /api/uavs/{id}/logs | Flight Logs snapshot and diagnostics |
| GET /api/uavs/{id}/mavlink_logs | MAVLink diagnostics/logs |
| POST /api/uavs/{id}/mode | Existing LOITER/GUIDED/AUTO quick controls |
| POST /api/uavs/{id}/commands | ARM/DISARM shortcuts and All flight operations form |
| POST /api/uavs/{id}/mission/upload | Per-UAV waypoint planner, takeoff altitude and optional ending RTL |
| POST /api/uavs/{id}/mission/clear | Confirmed onboard mission clear |
| POST /api/uavs/{id}/logs/clear | Selected-UAV all/flight/mavlink clear controls |
| GET /api/commands | Selected/all command history, pending queue, CSV export |
| GET /api/commands/{id} | Command-ID lookup and details |
| POST /api/commands/{id}/cancel | Cancel a QUEUED command from the selected-UAV queue or details |
| POST /api/commands/{id}/resolve | Existing UNKNOWN manual review notes |
| GET /api/events/history | Initial historical event load |
| WS /api/events | Live fleet, snapshots, command state and events with HTTP fallback |

All 13 tools in Ground's current whitelist are represented: `arm`, `disarm`, `set_mode_guided`, `set_mode_auto`, `loiter`, `takeoff`, `start_mission`, `set_current_waypoint`, `goto_location`, `return_to_home`, `land`, `pause`, `resume`. This was compared directly with `service.TOOLS`; no forced arm/disarm command is exposed.

The All flight operations form is collapsed by default. It validates coordinates, waypoint index, altitude and timeout and shows the pinned UAV/parameters before submitting. Takeoff requires current arming and GUIDED telemetry, without automatic arming. Ordinary disarm is enabled only with armed, valid near-zero relative altitude; the operator must still verify landing. Relative altitude is not a landed-state sensor. The flight controller remains responsible for pre-arm/disarm checks.

Queue cancellation only withdraws unsent QUEUED commands. It is neither an emergency stop nor cancellation of SENT work. It remains available when pending commands block new controls. UNKNOWN resolution records a manual note without converting history to SUCCEEDED or resending work. HTTP acceptance/ACK is distinguished from actual flight completion; check live telemetry and detailed results.

ArduCopter mission uploads now include the required takeoff item. Uploading alone never arms, takes off or starts AUTO. Optional RTL at the end and takeoff altitude are explicit. Local waypoint drafts remain per UAV. The local Bridge poll set now includes `mission logs mavlink_logs`; both vehicles' six snapshots were observed fresh. Only the Bridges were restarted to enable these polls; SITL and Mission Planner TCP connections were retained during this update.

The visible LLM card explains the current limitation: no deployed LLM service and no Ground natural-language API. The original single-UAV prompt/output components and Gateway LLM implementation remain in source. The card is disabled deliberately; no successful LLM inference is claimed. Camera remains marked unavailable. These need separate backend integration rather than additional frontend-only buttons.

## Validation scope

Production build and TypeScript pass; ESLint has 0 errors and 4 existing legacy warnings. Browser checks intercepted all 13 tools' writes and verified parameters, target pinning, confirmation cancellation, queued-command cancellation, mission upload/clear, log clear categories, command lookup, language rendering and 390px layout. These contract checks did not fly a vehicle, clear actual logs or overwrite a real mission.

A separate actual SITL browser check used Ground → DDS → Bridge → Gateway → Telemetry → SITL to ARM and DISARM UAV1. The ACK results and armed telemetry were confirmed; UAV2 stayed disarmed/STABILIZE. No takeoff or forced command was sent. UAV1 was restored to its pre-test GUIDED mode while disarmed. Other flight maneuvers have UI contract coverage, not full live flight acceptance.

Evidence and screenshots: `~/code/ground-local/ground-tools-validation/`. Existing backend UNKNOWN/DB/restart tests remain historical evidence; they were not all repeated in this UI update. Public/multi-user deployment and HTTP end-to-end idempotency remain previously tracked work. This is a local SITL baseline.

## Mode-dependent rejection feedback (2026-12-24)

Observed user ARM failures were flight-controller rejections in RTL (`Arm: RTL mode not armable`); earlier GUIDED ARM/DISARM acceptance did not imply all modes can arm. The interface now gates arming to its supported STABILIZE/GUIDED workflow, requires a fresh nonempty mission for AUTO/start/resume and armed telemetry for RTL/land. This is an explicit UI workflow restriction, not a claim that all other ArduPilot modes universally cannot arm.

The last failed operation displays time-correlated FC log messages scoped by UAV; details include the upstream ACK error. The UI never changes mode, forces arming, disables checks or retries automatically. Targeted fixtures passed with zero control POSTs. Investigation preserved the user's current modes. Local evidence: ~/code/ground-local/flight-failure-validation/REPORT.md.

## Start mission shortcut

A dedicated 開始任務 / Start mission button is now visible directly below ARM/DISARM on Dashboard and next to mission actions on the planner. It requires control permission, fresh onboard mission data and armed telemetry. The confirmation pins the UAV and warns that AUTO mission execution can begin takeoff immediately. If telemetry becomes disarmed while confirmation is open, confirmation is disabled. The original dropdown option remains available. UI checks intercept writes; no mission was started while validating this shortcut.

## Native DDS v2 deployment

The browser still uses only Ground HTTP/WebSocket. When Ground reports `transport=native_dds_v2`, the header shows DDS v2. Flight controls, mission upload/clear and logs use the same Ground API, now backed by typed native DDS and Rust Drone Server. No browser connection to Gateway or UAV Bridge is required. The loopback demo URL remains http://localhost:13111.
