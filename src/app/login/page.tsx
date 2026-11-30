import { PasswordForm } from "@/components/PasswordForm";

export const metadata = { title: "Sign in - Concur" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="tracking-[0.28em]">CONCUR</h1>
        <p className="text-sm text-ink-secondary">Run your life on purpose.</p>
      </div>
      <PasswordForm next={next ?? "/"} />
    </div>
  );
}
