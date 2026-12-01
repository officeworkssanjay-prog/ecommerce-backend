import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { AuthSkeleton } from "@/components/ui/Skeletons";

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthSkeleton fields={4} />}>
      <RegisterForm />
    </Suspense>
  );
}
