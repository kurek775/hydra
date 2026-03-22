import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import MemberForm from "@/components/MemberForm";
import { updateMember } from "@/actions/members";

/* Edit member page — pre-populates form with current member data */
export default async function EditMemberPage({
  params,
}: {
  params: Promise<{ teamId: string; memberId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { teamId: teamIdParam, memberId: memberIdParam } = await params;
  const teamId = parseInt(teamIdParam, 10);
  const memberId = parseInt(memberIdParam, 10);
  if (isNaN(teamId) || teamId <= 0 || isNaN(memberId) || memberId <= 0) notFound();

  const team = await prisma.team.findFirst({
    where: { id: teamId, userId: session.userId },
  });
  if (!team) notFound();

  const member = await prisma.member.findFirst({
    where: { id: memberId, teamId },
  });
  if (!member) notFound();

  /* Bind the teamId and memberId to the updateMember action */
  const updateMemberWithIds = updateMember.bind(null, team.id, member.id);

  return (
    <div className="max-w-lg mx-auto">
      <Link href={`/teams/${team.id}`} className="text-sm text-indigo-600 hover:text-indigo-500 mb-4 inline-block">
        &larr; Back to {team.name}
      </Link>
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Edit Member</h1>
      <Card>
        <MemberForm
          action={updateMemberWithIds}
          defaultValues={{ name: member.name, email: member.email, role: member.role }}
          submitLabel="Save Changes"
        />
      </Card>
    </div>
  );
}
