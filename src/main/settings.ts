import { app, safeStorage } from "electron";
import path from "path";
import { readJson, writeJson } from "../engine/store";
import { defaultCoursesRoot, getCoursesRoot, setCoursesRoot } from "./config";

/**
 * App settings, saved as settings.json in the app's own data folder (the
 * project folder doesn't exist in a downloaded app):
 *
 * - The Anthropic API key, encrypted with the OS keychain through safeStorage
 *   when that's available. A key in .env still works for development; a saved
 *   key takes priority. The engine reads process.env.ANTHROPIC_API_KEY, so the
 *   active key is put there. The key never goes to the window, only its last 4
 *   characters.
 * - The courses folder the user picked.
 * - Whether first-run setup is done.
 */
interface SavedSettings {
  /** Base64 of the encrypted key, or the plain key when encryption isn't available. */
  apiKey?: string;
  encrypted?: boolean;
  coursesDir?: string;
  setupDone?: boolean;
}

export interface KeyStatus {
  /** Where the active key came from, or null when there's no key. */
  source: "saved" | "env" | null;
  /** Last 4 characters of the active key, e.g. "…a1b2". */
  hint?: string;
}

export interface SettingsStatus {
  key: KeyStatus;
  coursesRoot: string;
  setupDone: boolean;
}

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
const load = () => readJson<SavedSettings>(settingsFile(), {});

async function update(patch: Partial<SavedSettings>) {
  const s = { ...(await load()), ...patch };
  for (const k of Object.keys(s) as (keyof SavedSettings)[]) if (s[k] === undefined) delete s[k];
  await writeJson(settingsFile(), s);
}

let envKey: string | undefined;
let keySource: KeyStatus["source"] = null;

function applyKey(saved: string | undefined) {
  const key = saved ?? envKey;
  if (key) process.env.ANTHROPIC_API_KEY = key;
  else delete process.env.ANTHROPIC_API_KEY;
  keySource = saved ? "saved" : envKey ? "env" : null;
}

/** Saves the key, encrypted with the OS keychain when that's available. */
async function storeKey(key: string) {
  const encrypted = await safeStorage.isAsyncEncryptionAvailable();
  const apiKey = encrypted ? (await safeStorage.encryptStringAsync(key)).toString("base64") : key;
  await update({ apiKey, encrypted });
}

async function decryptKey(s: SavedSettings): Promise<string | undefined> {
  if (!s.apiKey) return undefined;
  if (!s.encrypted) return s.apiKey;
  try {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(s.apiKey, "base64"));
    // The keychain's key was rotated: save the key again with the new one.
    if (shouldReEncrypt) await storeKey(result);
    return result;
  } catch {
    return undefined; // saved on another machine, or the keychain entry is gone
  }
}

/** Call once after the app is ready (safeStorage needs it), before the courses folder is used. */
export async function initSettings(): Promise<void> {
  envKey = process.env.ANTHROPIC_API_KEY || undefined;
  const s = await load();
  applyKey(await decryptKey(s));
  setCoursesRoot(s.coursesDir ?? defaultCoursesRoot);
}

export function keyStatus(): KeyStatus {
  const key = process.env.ANTHROPIC_API_KEY;
  return { source: keySource, ...(key ? { hint: `…${key.slice(-4)}` } : {}) };
}

export async function settingsStatus(): Promise<SettingsStatus> {
  return { key: keyStatus(), coursesRoot: getCoursesRoot(), setupDone: !!(await load()).setupDone };
}

/** Saves a new key, or removes the saved one when `key` is null. */
export async function saveApiKey(key: string | null): Promise<KeyStatus> {
  if (key === null) {
    await update({ apiKey: undefined, encrypted: undefined });
    applyKey(undefined);
    return keyStatus();
  }
  const trimmed = key.trim();
  if (!trimmed) throw new Error("Paste your API key first.");
  if (/\s/.test(trimmed)) throw new Error("That doesn't look like an API key (it has spaces in it).");
  await storeKey(trimmed);
  applyKey(trimmed);
  return keyStatus();
}

export async function saveCoursesDir(dir: string): Promise<void> {
  setCoursesRoot(dir);
  await update({ coursesDir: getCoursesRoot() });
}

export async function finishSetup(): Promise<void> {
  await update({ setupDone: true });
}
