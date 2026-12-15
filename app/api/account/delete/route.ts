import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const USER_TABLES_WITH_USER_ID = [
  "notification_log",
  "push_subscriptions",
  "notes",
  "contest_reviews",
  "prev_contest_status",
  "prep_tasks",
  "prep_plans",
  "reminders",
  "favorites",
] as const;

export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Account deletion is unavailable right now." },
      { status: 503 }
    );
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  const user = userData?.user;
  if (userErr || !user) {
    return NextResponse.json(
      { error: "Please sign in first to delete your account data." },
      { status: 401 }
    );
  }

  for (const table of USER_TABLES_WITH_USER_ID) {
    const { error } = await supabase.from(table).delete().eq("user_id", user.id);
    if (error) {
      console.error(`[ContestBell] Failed deleting user rows from ${table}:`, error.message);
      return NextResponse.json(
        { error: "Could not delete all account data right now. Please try again." },
        { status: 500 }
      );
    }
  }

  const { error: profileErr } = await supabase.from("profiles").delete().eq("id", user.id);
  if (profileErr) {
    console.error("[ContestBell] Failed deleting profile row:", profileErr.message);
    return NextResponse.json(
      { error: "Could not delete your profile right now. Please try again." },
      { status: 500 }
    );
  }

  let authRecordDeleted = false;
  const admin = createSupabaseAdminClient();
  if (admin) {
    const { error: adminErr } = await admin.auth.admin.deleteUser(user.id);
    if (adminErr) {
      console.error("[ContestBell] Admin deleteUser failed:", adminErr.message);
    } else {
      authRecordDeleted = true;
    }
  }

  await supabase.auth.signOut().catch(() => null);

  return NextResponse.json({
    ok: true,
    authRecordDeleted,
  });
}
