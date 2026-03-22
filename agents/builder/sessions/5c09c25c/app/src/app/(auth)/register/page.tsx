"use client";

import { useActionState } from "react";
import Link from "next/link";
import { register } from "@/actions/auth";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";

/* Registration page — email, password, confirm password form */
export default function RegisterPage() {
  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string; fieldErrors?: Record<string, string[]> } | null, formData: FormData) => {
      const result = await register(formData);
      return result ?? null;
    },
    null
  );

  return (
    <Card padding="lg">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Create an account</h1>
        <p className="mt-1 text-sm text-slate-500">Get started with TeamManager</p>
      </div>

      <form action={formAction} className="space-y-4">
        {state?.error && !state.fieldErrors && (
          <div className="rounded-lg bg-red-50 border border-red-200 p-3">
            <p className="text-sm text-red-600">{state.error}</p>
          </div>
        )}

        <Input
          id="email"
          name="email"
          type="email"
          label="Email"
          placeholder="you@example.com"
          error={state?.fieldErrors?.email?.[0]}
          required
        />

        <Input
          id="password"
          name="password"
          type="password"
          label="Password"
          placeholder="Min 8 chars, upper+lower+digit+special"
          error={state?.fieldErrors?.password?.[0]}
          required
          minLength={8}
        />

        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          label="Confirm Password"
          placeholder="Re-enter your password"
          error={state?.fieldErrors?.confirmPassword?.[0]}
          required
        />

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Creating account..." : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-500">
          Sign in
        </Link>
      </p>
    </Card>
  );
}
