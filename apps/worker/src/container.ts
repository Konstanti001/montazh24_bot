import { Container } from "@cloudflare/containers";
import type { Env } from "./env.ts";

/** Durable Object that owns one media-engine container (FFmpeg) per render job. */
export class MediaEngine extends Container<Env> {
  defaultPort = 8080;
  // Fallback only: the container stops itself 10 s after its job (media-engine/src/server.ts).
  sleepAfter = "5m";

  constructor(ctx: DurableObjectState<{}>, env: Env) {
    super(ctx, env);
    this.envVars = {
      CONTAINER_SECRET: env.INTERNAL_SECRET,
      STT_PROVIDER: env.STT_PROVIDER,
      STT_API_KEY: env.STT_API_KEY,
      ...(env.OPENAI_API_KEY ? { OPENAI_API_KEY: env.OPENAI_API_KEY } : {}),
      ...(env.ELEVENLABS_API_KEY ? { ELEVENLABS_API_KEY: env.ELEVENLABS_API_KEY } : {}),
      ...(env.GEMINI_API_KEY ? { GEMINI_API_KEY: env.GEMINI_API_KEY } : {}),
      ...(env.GOOGLE_TTS_API_KEY ? { GOOGLE_TTS_API_KEY: env.GOOGLE_TTS_API_KEY } : {}),
      ...(env.GEMINI_TTS_MODEL ? { GEMINI_TTS_MODEL: env.GEMINI_TTS_MODEL } : {}),
    };
  }

  /** Do not stop the container while it is still rendering. */
  override async onActivityExpired(): Promise<void> {
    try {
      const res = await this.containerFetch("http://media-engine/health");
      const { busy } = (await res.json()) as { busy: number };
      if (busy > 0) return; // activity timer is renewed, check again later
    } catch {}
    await this.stop();
  }
}
