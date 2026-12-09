import { describe, expect, it, vi } from "vitest";
import { log, requestLog } from "../../src/server/log";

describe("log", () => {
  it("writes one JSON line with ts, level, msg first", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    log("info", "hello", { rid: "r1" });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(spy.mock.calls[0][0]));
    expect(Object.keys(line).slice(0, 3)).toEqual(["ts", "level", "msg"]);
    expect(line.level).toBe("info");
    expect(line.msg).toBe("hello");
    expect(line.rid).toBe("r1");
    spy.mockRestore();
  });

  it("writes the request line with rid, method, path, status and ms", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    requestLog(new Request("http://example.com/healthz", { headers: { "cf-ray": "ray-1" } }), 200, 12.4);
    const line = JSON.parse(String(spy.mock.calls[0][0]));
    expect(line.msg).toBe("request");
    expect(line.rid).toBe("ray-1");
    expect(line.method).toBe("GET");
    expect(line.path).toBe("/healthz");
    expect(line.status).toBe(200);
    expect(line.ms).toBe(12);
    spy.mockRestore();
  });
});
