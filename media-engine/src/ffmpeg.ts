import { isInterruptedError } from "@montazher/shared";
import { spawn } from "node:child_process";

let stopping = false;
// Cloudflare sends SIGTERM before it stops the container (on a deploy). The server is PID 1, which ignores the
// signal anyway; the flag only lets a job that breaks after it say it was cut off, so the Worker starts it again.
process.on("SIGTERM", () => { stopping = true; });

/** True when the error came from the container being stopped, not from the job. */
export function wasInterrupted(e: unknown): boolean {
  return stopping || isInterruptedError(String((e as Error)?.message ?? e));
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Run a binary with an argument array. Never goes through a shell, so no
 * argument can be interpreted as a command. `onTime` (FFmpeg only): how many seconds of the output are written so far.
 */
export function run(bin: string, args: string[], opts: { timeoutMs?: number; onTime?: (sec: number) => void } = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const { onTime } = opts;
    const p = spawn(bin, onTime ? ["-progress", "pipe:1", ...args] : args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => {
      if (!onTime) return void (stdout += d);
      const at = String(d).match(/out_time_us=\d+/g)?.pop();
      if (at) onTime(Number(at.slice(12)) / 1e6);
    });
    p.stderr.on("data", (d) => {
      stderr += d;
      if (stderr.length > 4_000_000) stderr = stderr.slice(-2_000_000);
    });
    const timer = opts.timeoutMs ? setTimeout(() => p.kill("SIGKILL"), opts.timeoutMs) : undefined;
    p.on("error", reject);
    p.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

export async function runOk(bin: string, args: string[], what: string, timeoutMs = 20 * 60_000, onTime?: (sec: number) => void): Promise<RunResult> {
  const r = await run(bin, args, { timeoutMs, onTime });
  if (r.code !== 0) throw new Error(`${what} failed (code ${r.code}): ${r.stderr.slice(-1500)}`);
  return r;
}

export interface Probe {
  duration: number;
  hasAudio: boolean;
  hasVideo: boolean;
  width: number;
  height: number;
  /** Video transfer function, e.g. "arib-std-b67" (HLG, iPhone HDR) or "smpte2084" (PQ). */
  transfer: string;
  /** Frames per second of the video stream (0 when unknown). */
  fps: number;
}

/** "60000/1001" or "30" as a number; 0 for anything odd. */
export function parseRate(r: unknown): number {
  const [a, b] = String(r ?? "").split("/").map(Number);
  const v = b ? a! / b : a!;
  return Number.isFinite(v) && v > 0 && v < 1000 ? v : 0;
}

export async function probe(path: string): Promise<Probe> {
  const r = await runOk("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], "ffprobe");
  const j = JSON.parse(r.stdout) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; color_transfer?: string; avg_frame_rate?: string; r_frame_rate?: string }[] };
  const streams = j.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video");
  return {
    duration: Number(j.format?.duration ?? 0),
    hasAudio: streams.some((s) => s.codec_type === "audio"),
    hasVideo: Boolean(v),
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    transfer: v?.color_transfer ?? "",
    fps: parseRate(v?.avg_frame_rate) || parseRate(v?.r_frame_rate),
  };
}
