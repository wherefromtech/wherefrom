export type WherefromErrorCode = "invalid_input" | "model_request_failed" | "model_bad_output";

export class WherefromError extends Error {
  readonly code: WherefromErrorCode;

  constructor(message: string, code: WherefromErrorCode, options?: { cause?: unknown }) {
    super(`Wherefrom: ${message}`, options);
    this.name = "WherefromError";
    this.code = code;
  }
}
