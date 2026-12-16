import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

export default function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  return (
    <Suspense fallback={null}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/forgot-password">["searchParams"] }) {
  const { link } = await searchParams;
  return <ForgotPasswordForm linkInvalid={link === "invalid"} />;
}
