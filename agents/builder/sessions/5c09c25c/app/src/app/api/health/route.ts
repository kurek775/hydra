import { NextResponse } from "next/server";

/* Health check endpoint — returns 200 with status and timestamp */
export async function GET() {
  return NextResponse.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
}
