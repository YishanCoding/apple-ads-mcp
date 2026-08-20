import { createHash, randomUUID } from "node:crypto";


type Clock = () => number;
type TokenFactory = () => string;

interface PendingWrite {
  token: string;
  digest: string;
  method: string;
  path: string;
  body: unknown;
  expiresAt: number;
  irreversiblePhrase?: string;
  armed: boolean;
}

export interface WriteSafetyOptions {
  now?: Clock;
  tokenFactory?: TokenFactory;
  ttlMs?: number;
}

export class WriteConfirmationRequired extends Error {
  constructor(
    public readonly token: string,
    public readonly irreversiblePhrase: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "WriteConfirmationRequired";
  }
}

export class PlatformWriteSafetyGate {
  private readonly now: Clock;
  private readonly tokenFactory: TokenFactory;
  private readonly ttlMs: number;
  private readonly pending = new Map<string, PendingWrite>();

  constructor(options: WriteSafetyOptions = {}) {
    this.now = options.now ?? Date.now;
    this.tokenFactory = options.tokenFactory ?? randomUUID;
    this.ttlMs = options.ttlMs ?? 10 * 60_000;
  }

  assertAuthorized(method: string, path: string, body?: unknown): void {
    method = method.toUpperCase();
    if (!isMutatingRequest(method, path)) return;
    const digest = actionDigest(method, path, body);
    const armed = [...this.pending.values()].find((item) => item.armed);
    if (armed) {
      if (this.now() > armed.expiresAt) {
        this.pending.delete(armed.token);
        throw new Error("Write confirmation expired; request a new preview.");
      }
      if (armed.digest !== digest) {
        throw new Error("Confirmed write payload does not match this outbound request.");
      }
      this.pending.delete(armed.token);
      return;
    }

    const token = this.tokenFactory();
    const irreversiblePhrase = highConsequencePhrase(method, path, body);
    const item: PendingWrite = {
      token,
      digest,
      method,
      path,
      body,
      expiresAt: this.now() + this.ttlMs,
      irreversiblePhrase,
      armed: false,
    };
    this.pending.set(token, item);
    const preview = JSON.stringify({ method, path, body: body ?? null }, null, 2);
    throw new WriteConfirmationRequired(
      token,
      irreversiblePhrase,
      [
        "ACCOUNT WRITE BLOCKED — review the exact preview, then call platform_confirm_write.",
        `confirmationToken: ${token}`,
        irreversiblePhrase ? `irreversiblePhrase: ${irreversiblePhrase}` : "",
        preview,
      ].filter(Boolean).join("\n"),
    );
  }

  confirm(token: string, irreversiblePhrase?: string): void {
    const item = this.pending.get(token);
    if (!item) throw new Error("Unknown write confirmation token.");
    if (this.now() > item.expiresAt) {
      this.pending.delete(token);
      throw new Error("Write confirmation expired; request a new preview.");
    }
    if (item.irreversiblePhrase && !irreversiblePhrase) {
      throw new Error(
        `Irreversible confirmation required: ${item.irreversiblePhrase}`,
      );
    }
    if (item.irreversiblePhrase && irreversiblePhrase !== item.irreversiblePhrase) {
      throw new Error("Irreversible confirmation phrase does not match the preview.");
    }
    item.armed = true;
  }
}

export function isMutatingRequest(method: string, path: string): boolean {
  method = method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  if (method === "POST") {
    return !(
      path.endsWith("/query")
      || path.endsWith("/find")
      || path.startsWith("/reports/")
      || path.startsWith("/insights/")
      || path.startsWith("/suggestions/")
      || path.startsWith("/search/")
    );
  }
  return true;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stable(item)]),
    );
  }
  return value;
}

function actionDigest(method: string, path: string, body: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify([method, path, stable(body ?? null)]))
    .digest("hex");
}

function deletePhrase(path: string): string {
  const { entity, id } = resourceTarget(path);
  return `DELETE ${entity} ${id}`;
}

function resourceTarget(path: string, body?: unknown): { entity: string; id: string } {
  const parts = path.split("/").filter(Boolean);
  const last = parts.at(-1) ?? "resource";
  const hasIdentifier = parts.length > 1 && !last.includes("-") && !/s$/i.test(last);
  const resource = hasIdentifier ? (parts.at(-2) ?? "resource") : last;
  const payload = body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {};
  const nested = payload.campaign && typeof payload.campaign === "object"
    ? payload.campaign as Record<string, unknown>
    : payload;
  const id = hasIdentifier ? last : String(nested.name ?? "NEW");
  const entity = resource
    .replace(/-/g, "_")
    .replace(/s$/i, "")
    .toUpperCase();
  return { entity, id };
}

function containsField(
  value: unknown,
  predicate: (key: string, item: unknown) => boolean,
): boolean {
  if (Array.isArray(value)) return value.some((item) => containsField(item, predicate));
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, item]) => predicate(key, item) || containsField(item, predicate),
  );
}

function highConsequencePhrase(
  method: string,
  path: string,
  body: unknown,
): string | undefined {
  if (method === "DELETE") return deletePhrase(path);
  if (method === "POST" && path.includes("/delete/")) {
    const basePath = path.slice(0, path.indexOf("/delete/"));
    const { entity } = resourceTarget(basePath);
    return `DELETE ${entity} BULK`;
  }
  const payload = body && typeof body === "object"
    ? body as Record<string, unknown>
    : {};
  const { entity, id } = resourceTarget(path, body);
  if (containsField(body, (key, item) => key === "status" && item === "ENABLED")) {
    return `ENABLE ${entity} ${id}`;
  }
  if (containsField(body, (key) => ["dailyBudget", "dailyBudgetAmount", "budgetAmount"].includes(key))) {
    return `CHANGE BUDGET ${entity} ${id}`;
  }
  if (containsField(body, (key) => key === "targetCpa")) {
    return `CHANGE TARGET_CPA ${entity} ${id}`;
  }
  if (containsField(body, (key) => key === "bidAmount" || key === "defaultBidAmount")) {
    return `CHANGE BID ${entity} ${id}`;
  }
  if (method === "POST" && path === "/ad-accounts") {
    return `CREATE AD_ACCOUNT ${String(payload.name ?? "UNNAMED")}`;
  }
  if (method === "POST" && path === "/budget-orders") {
    return `CREATE BUDGET_ORDER ${String(payload.name ?? "UNNAMED")}`;
  }
  const recommendation = path.match(/^\/recommendations\/([^/]+)\/apply$/);
  if (method === "POST" && recommendation) {
    return `APPLY RECOMMENDATION ${recommendation[1]}`;
  }
  return undefined;
}

type CampaignLike = {
  biddingStrategy?: string | null;
  bidStrategy?: { bidStrategyType?: string; bidStrategyGoal?: string };
  supplyPlacement?: string | null;
  supplySources?: string[] | null;
};

function campaignStrategy(campaign: CampaignLike): string {
  return String(
    campaign.biddingStrategy ?? campaign.bidStrategy?.bidStrategyType ?? "",
  ).toUpperCase();
}

function campaignPlacement(campaign: CampaignLike): string {
  if (!campaign.supplyPlacement && campaign.supplySources?.length !== 1) {
    return "";
  }
  return String(
    campaign.supplyPlacement ?? campaign.supplySources?.[0] ?? "",
  ).toUpperCase();
}

export function assertKeywordBidAllowed(campaign: CampaignLike): void {
  const strategy = campaignStrategy(campaign);
  const placement = campaignPlacement(campaign);
  if (!strategy || !placement) {
    throw new Error("Campaign strategy or placement is missing; keyword bid fails closed.");
  }
  if (strategy !== "MANUAL_CPT" || placement !== "APPSTORE_SEARCH_RESULTS") {
    throw new Error(
      `Keyword bid requires MANUAL_CPT + APPSTORE_SEARCH_RESULTS; got ${strategy} + ${placement}.`,
    );
  }
}

export function assertMaxConversionsMutationAllowed(
  campaign: CampaignLike,
  body: object,
): void {
  if (campaignStrategy(campaign) !== "MAX_CONVERSIONS") return;
  const payload = body as Record<string, unknown>;
  const keys = Object.keys(payload);
  const allowed = new Set(["targetCpa", "dailyBudget", "dailyBudgetAmount"]);
  if (keys.length === 1 && payload.status === "PAUSED") return;
  const forbidden = keys.filter((key) => !allowed.has(key));
  if (forbidden.length) {
    throw new Error(
      `MAX_CONVERSIONS only permits targetCpa, dailyBudget, or emergency PAUSED; blocked: ${forbidden.join(", ")}.`,
    );
  }
}

export function validateBidStrategyPair(type: string, goal: string): void {
  const valid: Record<string, string> = {
    MANUAL_CPT: "TAP",
    MANUAL_CPM: "IMPRESSION",
    MAX_CONVERSIONS: "INSTALL",
    MAX_ENGAGEMENTS: "TAP",
  };
  if (valid[type] !== goal) {
    throw new Error(`Invalid bid strategy pair: ${type} + ${goal}.`);
  }
}
