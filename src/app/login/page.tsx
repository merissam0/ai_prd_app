import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={null}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { link } = await searchParams;
  return <AuthForm mode="signin" linkInvalid={link === "invalid"} />;
}
