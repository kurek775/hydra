"use client";

import { useState } from "react";
import Link from "next/link";
import { removeMember } from "@/actions/members";
import Button from "./ui/Button";
import ConfirmDialog from "./ui/ConfirmDialog";

/* Table row component for a single member in the team detail view */

interface MemberRowProps {
  id: number;
  name: string;
  email: string;
  role: string;
  teamId: number;
}

export default function MemberRow({ id, name, email, role, teamId }: MemberRowProps) {
  const [showConfirm, setShowConfirm] = useState(false);

  /* Bind the removeMember action with the teamId and memberId */
  const handleRemove = async () => {
    await removeMember(teamId, id);
  };

  return (
    <>
      <tr className="border-b border-slate-100 last:border-0">
        <td className="py-3 pr-4">
          <div className="font-medium text-slate-900">{name}</div>
        </td>
        <td className="py-3 pr-4">
          <div className="text-sm text-slate-500">{email}</div>
        </td>
        <td className="py-3 pr-4">
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            role === "admin"
              ? "bg-indigo-100 text-indigo-700"
              : "bg-slate-100 text-slate-700"
          }`}>
            {role}
          </span>
        </td>
        <td className="py-3 text-right">
          <div className="flex justify-end gap-2">
            <Link href={`/teams/${teamId}/members/${id}/edit`}>
              <Button variant="ghost" size="sm">Edit</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={() => setShowConfirm(true)}>
              Remove
            </Button>
          </div>
        </td>
      </tr>

      <ConfirmDialog
        open={showConfirm}
        title="Remove Member"
        message={`Are you sure you want to remove ${name} from this team?`}
        confirmLabel="Remove"
        onConfirm={handleRemove}
        onCancel={() => setShowConfirm(false)}
      />
    </>
  );
}
