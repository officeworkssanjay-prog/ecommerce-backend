"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ResetPasswordSchema } from "@ecommerce/shared-types";
import type { ResetPasswordInput } from "@ecommerce/shared-types";
import { useAuth } from "@/context/AuthContext";
import { ApiError, api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { Button } from "@/components/ui/Button";
import { FormError, Input } from "@/components/ui/Field";
import { AuthSkeleton } from "@/components/ui/Skeletons";
import { AuthShell } from "./AuthShell";

const onHashChange = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

/** The token travels in the URL fragment (#token=…), which browsers never send to a server. Null until hydrated. */
const useHash = () =>
  useSyncExternalStore<string | null>(
    onHashChange,
    () => window.location.hash,
    () => null
  );

export function ResetPasswordForm() {
  const hash = useHash();
  if (hash === null) return <AuthSkeleton fields={2} />;

  const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
  const valid = /^[a-f0-9]{64}$/.test(token);
  return (
    <AuthShell
      title="Set a new password"
      subtitle={valid ? "You will be signed out on all your devices." : "This page needs a valid reset link."}
      footer={
        <Link href="/login" className="font-bold text-gold-dark hover:underline">
          Back to sign in
        </Link>
      }
    >
      {valid ? (
        <PasswordFields key={token} token={token} />
      ) : (
        <div className="space-y-4">
          <FormError message="This reset link is incomplete or invalid. Open the full link you were sent, or request a new one." />
          <NewLink />
        </div>
      )}
    </AuthShell>
  );
}

function NewLink() {
  return (
    <p className="text-center text-xs">
      <Link href="/forgot-password" className="font-bold text-gold-dark hover:underline">
        Request a new link
      </Link>
    </p>
  );
}

function PasswordFields({ token }: { token: string }) {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const [linkRejected, setLinkRejected] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues: { token, password: "", passwordConfirmation: "" },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    setLinkRejected(false);
    try {
      await api.post("/auth/reset-password", values);
      router.replace("/login?reset=1"); // also drops the token from this history entry
      void refreshUser(); // a session of this account in this browser has just ended
    } catch (err) {
      setLinkRejected(err instanceof ApiError && err.status === 400 && Object.keys(err.errors).length === 0);
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormError message={formError} />
      {linkRejected && <NewLink />}
      <Input
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters, with at least one letter and one number."
        error={errors.password?.message}
        {...register("password")}
      />
      <Input label="Confirm new password" type="password" autoComplete="new-password" required error={errors.passwordConfirmation?.message} {...register("passwordConfirmation")} />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        {isSubmitting ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
