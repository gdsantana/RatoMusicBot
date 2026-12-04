import { startLogRetention } from "@rato-music/log-files";
import { resolve } from "node:path";
import { findWorkspaceRoot } from "./find-workspace-root";

export function getOperationalLogDirectory(): string {
  return resolve(findWorkspaceRoot(process.cwd()), process.env.OPERATIONAL_LOG_DIR || ".operational-logs");
}

export function startRetention(): void {
  startLogRetention(getOperationalLogDirectory());
}
