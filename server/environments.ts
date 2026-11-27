import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { EnvironmentError, type Environment, type SshEnvironment } from "./executor";

const execFileAsync = promisify(execFile);

const STORE_DIR = path.join(homedir(), ".git-graph");
const STORE_FILE = path.join(STORE_DIR, "connections.json");

export const LOCAL_ENVIRONMENT: Environment = { id: "local", kind: "local", label: "本机" };

interface StoredSshConnection {
  id: string;
  label: string;
  user: string;
  host: string;
  port: number | null;
}

interface StoreShape {
  connections: StoredSshConnection[];
}

function isStoredConnection(value: unknown): value is StoredSshConnection {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.label === "string" &&
    typeof record.user === "string" &&
    typeof record.host === "string" &&
    (record.port === null || typeof record.port === "number")
  );
}

async function readStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(STORE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    return {
      connections: Array.isArray(parsed.connections)
        ? parsed.connections.filter(isStoredConnection)
        : [],
    };
  } catch {
    // 文件不存在或内容损坏都按空列表处理，连接列表不是关键数据。
    return { connections: [] };
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  await mkdir(STORE_DIR, { recursive: true });
  await writeFile(STORE_FILE, JSON.stringify(store, null, 2), "utf8");
}

export interface WslDiscovery {
  /** 当前平台是否支持 WSL（只有 Windows 支持）。 */
  supported: boolean;
  /** wsl 命令是否可用。 */
  available: boolean;
  distros: string[];
}

export async function listWslDistros(): Promise<WslDiscovery> {
  if (process.platform !== "win32") {
    return { supported: false, available: false, distros: [] };
  }

  try {
    const { stdout } = await execFileAsync("wsl.exe", ["-l", "-q"], {
      encoding: "buffer",
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 1024 * 1024,
    });
    // wsl.exe 输出 UTF-16LE，带 BOM 与结尾的 NUL。
    const text = (stdout as Buffer).toString("utf16le").replace(/\0/g, "");
    const distros = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return { supported: true, available: true, distros };
  } catch {
    return { supported: true, available: false, distros: [] };
  }
}

export interface EnvironmentListResult {
  environments: Environment[];
  wslSupported: boolean;
  wslAvailable: boolean;
}

export async function listEnvironments(): Promise<EnvironmentListResult> {
  const wsl = await listWslDistros();
  const store = await readStore();

  const environments: Environment[] = [
    LOCAL_ENVIRONMENT,
    ...wsl.distros.map<Environment>((distro) => ({
      id: `wsl:${distro}`,
      kind: "wsl",
      label: `WSL · ${distro}`,
    })),
    ...store.connections.map<Environment>((connection) => ({
      id: connection.id,
      kind: "ssh",
      label: connection.label,
    })),
  ];

  return { environments, wslSupported: wsl.supported, wslAvailable: wsl.available };
}

/**
 * 只允许使用列表里存在的环境。调用方传入的 id 必须命中本机、已发现的 WSL 发行版
 * 或已保存的 SSH 连接之一，避免接口变成任意主机的中转。
 */
export async function getEnvironment(id: string): Promise<Environment> {
  if (id === LOCAL_ENVIRONMENT.id) {
    return LOCAL_ENVIRONMENT;
  }

  if (id.startsWith("wsl:")) {
    const distro = id.slice("wsl:".length);
    const wsl = await listWslDistros();
    if (!distro || !wsl.distros.includes(distro)) {
      throw new EnvironmentError("未找到该 WSL 发行版", 400);
    }
    return { id, kind: "wsl", label: `WSL · ${distro}` };
  }

  const store = await readStore();
  const connection = store.connections.find((item) => item.id === id);
  if (!connection) {
    throw new EnvironmentError("未知的环境，请先在连接列表中添加", 400);
  }
  const ssh: SshEnvironment = {
    id: connection.id,
    kind: "ssh",
    label: connection.label,
    user: connection.user,
    host: connection.host,
    port: connection.port,
  };
  return ssh;
}

export interface AddSshConnectionInput {
  label?: string;
  user: string;
  host: string;
  port?: number | null;
}

export async function addSshConnection(input: AddSshConnectionInput): Promise<Environment> {
  const user = input.user.trim();
  const host = input.host.trim();

  if (!/^[A-Za-z0-9._-]+$/.test(user)) {
    throw new EnvironmentError("用户名格式不正确", 400);
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(host)) {
    throw new EnvironmentError("主机格式不正确", 400);
  }

  const port = input.port ?? null;
  if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new EnvironmentError("端口不合法", 400);
  }

  const store = await readStore();
  if (store.connections.some((c) => c.user === user && c.host === host && c.port === port)) {
    throw new EnvironmentError("该连接已存在", 409);
  }

  const label = (input.label?.trim() || `${user}@${host}`).slice(0, 60);
  const connection: StoredSshConnection = {
    id: `ssh:${randomUUID().slice(0, 8)}`,
    label,
    user,
    host,
    port,
  };

  store.connections.push(connection);
  await writeStore(store);

  return { id: connection.id, kind: "ssh", label: connection.label };
}

export async function deleteSshConnection(id: string): Promise<void> {
  const store = await readStore();
  const next = store.connections.filter((connection) => connection.id !== id);
  if (next.length === store.connections.length) {
    throw new EnvironmentError("该连接不存在", 404);
  }
  await writeStore({ connections: next });
}
