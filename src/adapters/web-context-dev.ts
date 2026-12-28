import { readBoundedBody } from "@/application/webhook-body";

export interface ContextWebOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly reserveRequest?: () => Promise<(credits: number) => Promise<void>>;
  readonly timeoutMs?: number;
}

export class ContextWebUnavailable extends Error {
  constructor(
    message: string,
    readonly creditsUsed = 0,
    readonly status?: number,
  ) {
    super(message);
  }
}

export class ContextDevWebClient {
  protected readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: ContextWebOptions) {
    if (!options.apiKey.trim()) {
      throw new Error("Context.dev API key is required.");
    }
    this.baseUrl = (options.baseUrl ?? "https://api.context.dev/v1").replace(
      /\/+$/,
      "",
    );
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  protected async request(
    pathOrUrl: string,
    init: {
      readonly method: "GET" | "POST";
      readonly body?: string;
      readonly optional?: boolean;
    },
  ): Promise<{ readonly body: unknown; readonly creditsUsed: number }> {
    // Reserve before each independently billed request. Keep the reservation
    // when an interrupted response leaves the cost unknown.
    const settle = await this.options
      .reserveRequest?.()
      .catch((error: unknown) => {
        if (
          init.optional &&
          error instanceof Error &&
          "code" in error &&
          (error.code === "BUDGET_EXCEEDED" || error.code === "RATE_LIMITED")
        )
          throw new ContextWebUnavailable("Discovery reservation denied.");
        throw error;
      });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(
        pathOrUrl.startsWith("https://")
          ? pathOrUrl
          : `${this.baseUrl}${pathOrUrl}`,
        {
          method: init.method,
          redirect: "error",
          headers: {
            Authorization: `Bearer ${this.options.apiKey}`,
            Accept: "application/json",
            ...(init.body ? { "Content-Type": "application/json" } : {}),
          },
          body: init.body,
          signal: controller.signal,
        },
      ).catch(() => {
        throw new ContextWebUnavailable("Context.dev could not be reached.");
      });
      const header = response.headers.get("x-credits-used");
      const parsed =
        header !== null && /^\d+$/.test(header) ? Number(header) : NaN;
      const reported = Number.isSafeInteger(parsed) ? parsed : null;
      if (!response.ok) {
        // Context.dev's credits contract excludes server, validation, auth,
        // timeout and rate-limit errors. A processed 404 can still cost a credit.
        if (reported !== null) await settle?.(reported);
        else if (
          header === null &&
          (response.status >= 500 ||
            [400, 401, 403, 408, 429].includes(response.status))
        ) {
          await settle?.(0);
        }
        throw new ContextWebUnavailable(
          `Context.dev web request failed with HTTP ${response.status}.`,
          reported ?? 0,
          response.status,
        );
      }
      // A completed charge can outlive a broken stream. Keep settlement
      // outside the parse path so a ledger failure never triggers a retry.
      let responseBody: unknown;
      try {
        const raw = await readBoundedBody(response, 4 * 1024 * 1024);
        if (!raw) throw new Error("Response too large.");
        responseBody = JSON.parse(raw.toString("utf8"));
      } catch {
        if (reported !== null) await settle?.(reported);
        // A malformed success must not enable optional paid fallback calls.
        throw new Error("Context.dev response could not be read.");
      }
      const metadataCredits =
        typeof responseBody === "object" &&
        responseBody !== null &&
        "key_metadata" in responseBody &&
        typeof responseBody.key_metadata === "object" &&
        responseBody.key_metadata !== null &&
        "credits_consumed" in responseBody.key_metadata
          ? responseBody.key_metadata.credits_consumed
          : null;
      const creditsUsed = header === null ? metadataCredits : reported;
      if (
        typeof creditsUsed !== "number" ||
        !Number.isSafeInteger(creditsUsed) ||
        creditsUsed < 0 ||
        (metadataCredits !== null && creditsUsed !== metadataCredits)
      ) {
        throw new Error(
          "Context.dev usage metadata is unavailable or invalid.",
        );
      }
      await settle?.(creditsUsed);
      return { body: responseBody, creditsUsed };
    } finally {
      clearTimeout(timer);
    }
  }
}
