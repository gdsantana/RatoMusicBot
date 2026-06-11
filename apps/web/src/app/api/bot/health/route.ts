import { NextResponse } from "next/server";
import { getBotHealth } from "@/lib/bot-api";

export async function GET() {
  const health = await getBotHealth();
  const status = health.ok ? 200 : 502;

  return NextResponse.json(health, { status });
}
