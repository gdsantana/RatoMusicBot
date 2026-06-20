import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { findWorkspaceRoot } from "./src/lib/find-workspace-root";

const workspaceRoot = findWorkspaceRoot(process.cwd());

loadEnvConfig(workspaceRoot, process.env.NODE_ENV !== "production", undefined, true);

const publicEnv = {
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
};

const nextConfig: NextConfig = {
  env: publicEnv,
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
