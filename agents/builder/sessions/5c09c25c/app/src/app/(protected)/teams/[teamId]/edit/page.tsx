import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import TeamForm from "@/components/TeamForm";
import { updateTeam } from "@/actions/teams";

/* Edit team page — pre-populates form with current team data */
export default async function EditTeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { teamId: teamIdParam } = await params;
  const teamId = parseInt(teamIdParam, 10);
  if (isNaN(teamId) || teamId <= 0) notFound();

  const team = await prisma.team.findFirst({
    where: { id: teamId, userId: session.userId },
  });

  if (!team) notFound();

  /* Bind the teamId to the updateTeam action */
  const updateTeamWithId = updateTeam.bind(null, team.id);

  return (
    <div className="max-w-lg mx-auto">
      <Link href={`/teams/${team.id}`} className="text-sm text-indigo-600 hover:text-indigo-500 mb-4 inline-block">
        &larr; Back to Team
      </Link>
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Edit Team</h1>
      <Card>
        <TeamForm
          action={updateTeamWithId}
          defaultValues={{ name: team.name, description: team.description }}
          submitLabel="Save Changes"
        />
      </Card>
    </div>
  );
}
