import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/auth-actions";

/** Shows who is signed in plus a sign-out button. Renders nothing for signed-out visitors. */
export async function UserNav() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="hidden max-w-[11rem] truncate text-muted md:inline" title={data.user.email}>
        {data.user.email}
      </span>
      <form action={signOut}>
        <button
          type="submit"
          className="whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-1 hover:bg-accent-soft"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
