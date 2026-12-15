import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/auth-actions";

/** Shows who is signed in plus a sign-out button. Renders nothing for signed-out visitors. */
export async function UserNav() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="hidden text-zinc-500 sm:inline">{data.user.email}</span>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-3 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
