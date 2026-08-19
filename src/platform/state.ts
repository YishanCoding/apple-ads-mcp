// src/platform/state.ts
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const STATE_DIR = join(homedir(), ".apple-ads-mcp");
const STATE_FILE = join(STATE_DIR, "platform-state.json");

interface PlatformState {
  adAccountId?: string;
}

export function loadPlatformState(): PlatformState {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf-8"));
  } catch {
    return {};
  }
}

export function savePlatformState(state: PlatformState): void {
  try {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error("[platform-state] Failed to save state:", err);
  }
}
