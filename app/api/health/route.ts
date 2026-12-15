import { NextResponse, connection } from "next/server";
import { getContestSourceHealth } from "@/lib/contest-service";

export async function GET() {
  await connection();
  const health = await getContestSourceHealth(true);

  return NextResponse.json(health, {
    status: health.status === "failing" ? 503 : 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
