import { NextResponse, connection } from "next/server";
import { getContestsSnapshot } from "@/lib/contest-service";

export async function GET() {
  await connection();
  const data = await getContestsSnapshot();

  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
