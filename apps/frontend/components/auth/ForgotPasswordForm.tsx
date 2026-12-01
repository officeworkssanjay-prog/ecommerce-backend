"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ForgotPasswordSchema } from "@ecommerce/shared-types";
import type { ForgotPasswordInput } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { Button } from "@/components/ui/Button";
import { FormError, Input } from "@/components/ui/Field";
import { AuthNotice, AuthShell } from "./AuthShell";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(ForgotPasswordSchema), defaultValues: { email: "" } });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post("/auth/forgot-password", values);
      setSent(true);
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Ask our team for a link to set a new one."
      footer={
        <>
          Remembered it?{" "}
          <Link href="/login" className="font-bold text-gold-dark hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <AuthNotice>
            If an active account exists for this email, our team has received your request. They will check it is really you and contact you, using the email or phone on your account, with a link to set a new password.
          </AuthNotice>
          <p className="text-xs text-ink/60">
            No email is sent automatically. The link works for 60 minutes after our team creates it. Need help sooner?{" "}
            <Link href="/contact" className="font-bold text-gold-dark hover:underline">
              Contact us
            </Link>
            .
          </p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormError message={formError} />
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            hint="The email you use to sign in. Our team will contact you with a reset link; it is not sent automatically."
            error={errors.email?.message}
            {...register("email")}
          />
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            {isSubmitting ? "Sending request…" : "Request a reset link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
