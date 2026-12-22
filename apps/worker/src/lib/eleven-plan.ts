import type { Env } from "../env.ts";
import { elevenErrorText } from "@montazher/shared";
import { OWNER_TG_ID } from "./db.ts";
import { Telegram } from "./telegram.ts";

/**
 * Тариф ElevenLabs в админке и напоминание о списании (Mi 2026-12-22: «какой тариф, сколько токенов… чтобы уведомление
 * дня за 3 пришло, что будет оплата списана»). Берём из самого ElevenLabs по ключу бота; ключу нужно разрешение «User».
 */
export interface ElevenPlan {
  tier: string;
  /** Кредиты периода: потрачено, всего, осталось. */
  used: number; limit: number; left: number;
  /** Когда кредиты обновятся (мс). */
  resetAt: number | null;
  /** Следующее списание (мс) и сумма с налогом; null — списания не будет (бесплатный тариф или подписка отменена). */
  renewAt: number | null; amount: number | null; currency: string;
  voices: number; voiceLimit: number;
  /** Подписка отменена и доживает оплаченный период. */
  canceled: boolean;
  /** Последняя оплата не прошла. */
  unpaid: boolean;
}

export const ELEVEN_BILLING_URL = "https://elevenlabs.io/app/subscription/api";
const DAY = 24 * 3600_000, HOUR = 3600_000;
/** Дни считаем по Москве, как расписание публикаций. */
const TZ = 3 * HOUR;
const REMIND_DAYS = 3;

export class ElevenPlanError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

interface RawInvoice { amount_due_cents?: number; next_payment_attempt_unix?: number | null }
interface RawPlan {
  tier?: string; status?: string; character_count?: number; character_limit?: number; next_character_count_reset_unix?: number | null;
  voice_slots_used?: number; voice_limit?: number; currency?: string | null; next_invoice?: RawInvoice | null;
  has_open_invoices?: boolean; pending_change?: { kind?: string } | null;
}

export function readPlan(j: RawPlan): ElevenPlan {
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const used = n(j.character_count), limit = n(j.character_limit);
  const tier = String(j.tier ?? "free").slice(0, 40);
  const resetAt = n(j.next_character_count_reset_unix) * 1000 || null;
  const canceled = j.status === "canceled" || j.pending_change?.kind === "cancel";
  const paid = tier !== "free" && !canceled;
  const inv = j.next_invoice;
  return {
    tier, used, limit, left: Math.max(0, limit - used), resetAt,
    renewAt: paid ? n(inv?.next_payment_attempt_unix) * 1000 || resetAt : null,
    amount: paid && typeof inv?.amount_due_cents === "number" ? inv.amount_due_cents / 100 : null,
    currency: String(j.currency ?? "usd").toLowerCase(),
    voices: n(j.voice_slots_used), voiceLimit: n(j.voice_limit),
    canceled, unpaid: ["past_due", "unpaid", "incomplete"].includes(j.status ?? ""),
  };
}

export async function elevenPlan(env: Pick<Env, "ELEVENLABS_API_KEY">, f: typeof fetch = fetch): Promise<ElevenPlan> {
  const res = await f("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": env.ELEVENLABS_API_KEY! }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ElevenPlanError(res.status, `ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return readPlan((await res.json()) as RawPlan);
}

/** Почему тариф не показать, простыми словами. */
export function planErrorText(e: unknown): string {
  const msg = String((e as Error)?.message ?? e);
  if (/permission/i.test(msg)) return "Ключу ElevenLabs не хватает разрешения «User». Включите его на сайте: API keys → три точки у ключа → Edit → User → Access → Save Changes";
  return elevenErrorText(msg) ?? "ElevenLabs сейчас не отвечает. Откройте раздел ещё раз чуть позже";
}

const dayOf = (ms: number) => Math.floor((ms + TZ) / DAY);
const fmtInt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const SIGN: Record<string, string> = { usd: "$", eur: "€", gbp: "£" };
export const money = (n: number, cur: string) => (SIGN[cur] ? `${SIGN[cur]}${n.toFixed(2)}` : `${n.toFixed(2)} ${cur.toUpperCase()}`);

/** Текст напоминания или null: списания не будет, до него больше трёх дней или о нём уже сказали. */
export function billReminder(p: ElevenPlan, now: number, remindedFor: number | null): string | null {
  if (!p.renewAt || p.renewAt <= now) return null;
  const days = dayOf(p.renewAt) - dayOf(now);
  if (days > REMIND_DAYS) return null;
  // Время списания у ElevenLabs может сдвинуться на часы; следующий платёж — не раньше чем через месяц.
  if (remindedFor && Math.abs(p.renewAt - remindedFor) < 10 * DAY) return null;
  const when = days <= 0 ? "Сегодня" : days === 1 ? "Завтра" : `Через ${days} дня`;
  const date = new Date(p.renewAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });
  const tier = p.tier.replace(/_/g, " ").replace(/[<>&]/g, "").replace(/^./, (c) => c.toUpperCase());
  return `💳 <b>${when}, ${date}, ElevenLabs спишет ${p.amount === null ? "оплату" : money(p.amount, p.currency)}</b> за тариф ${tier}.\n\n`
    + `Осталось кредитов: ${fmtInt(p.left)} из ${fmtInt(p.limit)}.\n`
    + "Если продлевать не нужно, отмените подписку на сайте до этого дня.";
}

/** Раз в день, с 12 до 21 по Москве: скоро ли списание. Не ответил ElevenLabs — ещё раз через десять минут. */
export async function elevenBillTick(env: Env, now = Date.now(), f: typeof fetch = fetch): Promise<void> {
  if (!env.ELEVENLABS_API_KEY) return;
  const hour = Math.floor(((now + TZ) % DAY) / HOUR);
  if (hour < 12 || hour >= 21) return;
  const row = await env.DB.prepare(`SELECT checked_at, reminded_for FROM paid_services WHERE service = 'elevenlabs'`).first<{ checked_at: number; reminded_for: number | null }>();
  if (row && dayOf(row.checked_at) === dayOf(now)) return;
  let remindedFor = row?.reminded_for ?? null;
  try {
    const plan = await elevenPlan(env, f);
    const text = billReminder(plan, now, remindedFor);
    if (text) {
      await Telegram.from(env).sendMessage(OWNER_TG_ID, text, [[{ text: "Открыть подписку", url: ELEVEN_BILLING_URL }]]);
      remindedFor = plan.renewAt;
    }
  } catch (e) {
    // Ключ не подошёл или без разрешения: до завтра само не починится, админка скажет, что включить.
    if (!(e instanceof ElevenPlanError) || (e.status !== 401 && e.status !== 403)) throw e;
    console.error("eleven plan", e.message);
  }
  await env.DB.prepare(
    `INSERT INTO paid_services (service, checked_at, reminded_for) VALUES ('elevenlabs', ?, ?)
     ON CONFLICT(service) DO UPDATE SET checked_at = excluded.checked_at, reminded_for = excluded.reminded_for`,
  ).bind(now, remindedFor).run();
}
