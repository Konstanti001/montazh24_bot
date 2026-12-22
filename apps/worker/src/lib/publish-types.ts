/** Shared by the platforms of `publish.ts`. */
export interface Tokens { access: string; refresh?: string; expiresIn: number; scope?: string }

export class PublishError extends Error {
  /** What the person reads. */
  userText: string;
  /** «reauth»: only a new sign-in helps. */
  code: string;
  constructor(userText: string, code = "failed") { super(userText); this.userText = userText; this.code = code; }
}
