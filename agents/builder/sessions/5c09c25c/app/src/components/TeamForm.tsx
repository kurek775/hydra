"use client";

import { useActionState } from "react";
import Input from "./ui/Input";
import Button from "./ui/Button";

/* Shared form component for creating and editing teams */

interface TeamFormProps {
  action: (formData: FormData) => Promise<{ error?: string; fieldErrors?: Record<string, string[]> } | void>;
  defaultValues?: { name: string; description: string };
  submitLabel: string;
}

export default function TeamForm({ action, defaultValues, submitLabel }: TeamFormProps) {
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
        label="Team Name"
        placeholder="Enter team name"
        defaultValue={defaultValues?.name}
        error={state?.fieldErrors?.name?.[0]}
        required
        maxLength={100}
      />

      <div className="w-full">
        <label htmlFor="description" className="block text-sm font-medium text-slate-700 mb-1">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          placeholder="Enter team description (optional)"
          defaultValue={defaultValues?.description}
          rows={3}
          maxLength={500}
          className={`block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors ${
            state?.fieldErrors?.description ? "border-red-300 focus:ring-red-500" : "border-slate-300"
          }`}
        />
        {state?.fieldErrors?.description?.[0] && (
          <p className="mt-1 text-sm text-red-600">{state.fieldErrors.description[0]}</p>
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
