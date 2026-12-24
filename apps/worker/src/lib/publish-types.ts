/** Shared by the platforms of `publish.ts`. */
export interface Tokens { access: string; refresh?: string; expiresIn: number; scope?: string }

export class PublishError extends Error {
  /** What the person reads. */
  userText: string;
  /** «reauth»: only a new sign-in helps. */
  code: string;
  constructor(userText: string, code = "failed") { super(userText); this.userText = userText; this.code = code; }
}

/**
 * The apps we made on the platforms (2026-12-22). These ids are public: every sign-in link carries them. Only the
 * app's secret key is a secret in GitHub, so the owner has one key to put there per platform.
 */
export const APPS = {
  /** Meta «Basair Publisher»; `config` is the set of rights made in the app's «API setup with Unified login». */
  instagram: { id: "1202662982117676", config: "946759471762833" },
  /** Pinterest «Басаир AI Montazher» (its first app, «Басаир Publisher» 1659918, was denied). `trial`: until Pinterest gives Standard access, Pins go to its sandbox. */
  pinterest: { id: "1661551", trial: true },
} as const;
