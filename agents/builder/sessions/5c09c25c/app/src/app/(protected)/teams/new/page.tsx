import Card from "@/components/ui/Card";
import TeamForm from "@/components/TeamForm";
import { createTeam } from "@/actions/teams";

/* New team page — renders the team creation form */
export default function NewTeamPage() {
  return (
    <div className="max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Create Team</h1>
      <Card>
        <TeamForm action={createTeam} submitLabel="Create Team" />
      </Card>
    </div>
  );
}
