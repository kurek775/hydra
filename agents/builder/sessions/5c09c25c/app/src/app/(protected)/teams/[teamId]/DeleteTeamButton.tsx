"use client";

import { useState } from "react";
import { deleteTeam } from "@/actions/teams";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

/* Client component for delete team with confirmation dialog */
export default function DeleteTeamButton({ teamId, teamName }: { teamId: number; teamName: string }) {
  const [showConfirm, setShowConfirm] = useState(false);

  const handleDelete = async () => {
    await deleteTeam(teamId);
  };

  return (
    <>
      <Button variant="danger" onClick={() => setShowConfirm(true)}>
        Delete Team
      </Button>
      <ConfirmDialog
        open={showConfirm}
        title="Delete Team"
        message={`Are you sure you want to delete "${teamName}"? This will also remove all members. This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setShowConfirm(false)}
      />
    </>
  );
}
