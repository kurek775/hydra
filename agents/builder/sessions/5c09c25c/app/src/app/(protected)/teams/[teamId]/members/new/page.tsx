import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import MemberForm from "@/components/MemberForm";
import { addMember } from "@/actions/members";

/* Add member page — form to add a new member to a team */
export default async function NewMemberPage({ params }: { params: Promise<{ teamId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { teamId: teamIdParam } = await params;
  const teamId = parseInt(teamIdParam, 10);
  if (isNaN(teamId) || teamId <= 0) notFound();

  const team = await prisma.team.findFirst({
    where: { id: teamId, userId: session.userId },
  });

  if (!team) notFound();

  /* Bind the teamId to the addMember action */
  const addMemberWithTeamId = addMember.bind(null, team.id);

  return (
    <div className="max-w-lg mx-auto">
      <Link href={`/teams/${team.id}`} className="text-sm text-indigo-600 hover:text-indigo-500 mb-4 inline-block">
        &larr; Back to {team.name}
      </Link>
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Add Member</h1>
      <Card>
        <MemberForm action={addMemberWithTeamId} submitLabel="Add Member" />
      </Card>
    </div>
  );
}
