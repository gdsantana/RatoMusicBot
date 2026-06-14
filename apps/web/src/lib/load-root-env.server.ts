import "server-only";

import { loadEnvConfig } from "@next/env";
import { findWorkspaceRoot } from "./find-workspace-root";

let loaded = false;

export function loadRootEnv() {
  if (loaded) {
    return;
  }

  loadEnvConfig(findWorkspaceRoot(process.cwd()), process.env.NODE_ENV !== "production", undefined, true);
  loaded = true;
}
