import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
const allowed =
  /^(api\/llm\/proposals(?:\/[a-f0-9-]+(?:\/(?:approve|reject))?)?|health|api\/uavs(?:\/[a-z][a-z0-9_]{0,31}(?:\/(?:telemetry|position|status|mission(?:\/(?:upload|clear))?|logs(?:\/clear)?|mavlink_logs|commands|mode))?)?|api\/commands(?:\/[a-f0-9-]+(?:\/(?:cancel|resolve))?)?|api\/events\/history)$/;
async function proxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const route = path.join("/");
  if (!allowed.test(route))
    return NextResponse.json(
      { error: "unsupported_ground_route" },
      { status: 404 },
    );
  if (req.method === "POST" && req.headers.get("origin")) {
    try {
      if (new URL(req.headers.get("origin")!).host !== req.headers.get("host"))
        return NextResponse.json(
          { error: "origin_not_allowed" },
          { status: 403 },
        );
    } catch {
      return NextResponse.json(
        { error: "origin_not_allowed" },
        { status: 403 },
      );
    }
  }
  const base = process.env.GROUND_SERVER_URL ?? "http://127.0.0.1:3400";
  try {
    const url = new URL(base);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw new Error("Invalid Ground URL");
    let body: string | undefined;
    if (req.method === "POST") {
      const reader = req.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      if (reader) {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > 1024 * 1024) {
            await reader.cancel();
            return NextResponse.json({ error: "request_too_large" }, { status: 413 });
          }
          chunks.push(chunk.value);
        }
      }
      body = Buffer.concat(chunks).toString("utf8");
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (process.env.GROUND_API_KEY)
      headers["X-API-Key"] = process.env.GROUND_API_KEY;
    const upstream = await fetch(
      `${base.replace(/\/$/, "")}/${route}${req.nextUrl.search}`,
      {
        method: req.method,
        headers,
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(route.startsWith("api/llm/") ? 45000 : 8000),
        redirect: "error",
      },
    );
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Ground Server 暫時無法連線，請確認服務已啟動。" },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as POST };
