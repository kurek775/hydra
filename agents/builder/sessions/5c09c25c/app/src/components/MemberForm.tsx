"use client";

import { useActionState } from "react";
import Input from "./ui/Input";
import Button from "./ui/Button";

/* Shared form component for adding and editing team members */

interface MemberFormProps {
  action: (formData: FormData) => Promise<{ error?: string; fieldErrors?: Record<string, string[]> } | void>;
  defaultValues?: { name: string; email: string; role: string };
  submitLabel: string;
}

export default function MemberForm({ action, defaultValues, submitLabel }: MemberFormProps) {
  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string; fieldErrors?: Record<string, string[]> } | null, formData: FormData) => {
      const result = await action(formData);
      return result ?? null;
    },
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      {state?.error && !state.fieldErrors && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3">
          <p className="text-sm text-red-600">{state.error}</p>
        </div>
      )}

      <Input
        id="name"
        name="name"
        label="Name"
        placeholder="Enter member name"
        defaultValue={defaultValues?.name}
        error={state?.fieldErrors?.name?.[0]}
        required
        maxLength={100}
      />

      <Input
        id="email"
        name="email"
        type="email"
        label="Email"
        placeholder="Enter member email"
        defaultValue={defaultValues?.email}
        error={state?.fieldErrors?.email?.[0]}
        required
        maxLength={255}
      />

      <div className="w-full">
        <label htmlFor="role" className="block text-sm font-medium text-slate-700 mb-1">
          Role
        </label>
        <select
          id="role"
          name="role"
          defaultValue={defaultValues?.role || "member"}
          className={`block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors ${
            state?.fieldErrors?.role ? "border-red-300 focus:ring-red-500" : "border-slate-300"
          }`}
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        {state?.fieldErrors?.role?.[0] && (
          <p className="mt-1 text-sm text-red-600">{state.fieldErrors.role[0]}</p>
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
