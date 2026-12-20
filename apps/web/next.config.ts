import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { findWorkspaceRoot } from "./src/lib/find-workspace-root";

const workspaceRoot = findWorkspaceRoot(process.cwd());

loadEnvConfig(workspaceRoot, process.env.NODE_ENV !== "production", undefined, true);

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
