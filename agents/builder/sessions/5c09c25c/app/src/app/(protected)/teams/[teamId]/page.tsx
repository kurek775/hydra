import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import MemberRow from "@/components/MemberRow";
import EmptyState from "@/components/ui/EmptyState";
import DeleteTeamButton from "./DeleteTeamButton";

/* Team detail page — shows team info, members list, and action buttons */
export default async function TeamDetailPage({ params }: { params: Promise<{ teamId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { teamId: teamIdParam } = await params;
  const teamId = parseInt(teamIdParam, 10);
  if (isNaN(teamId) || teamId <= 0) notFound();

  const team = await prisma.team.findFirst({
    where: { id: teamId, userId: session.userId },
    include: { members: { orderBy: { createdAt: "desc" } } },
  });

  if (!team) notFound();

  return (
    <div>
      {/* Team header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <Link href="/dashboard" className="text-sm text-indigo-600 hover:text-indigo-500 mb-2 inline-block">
            &larr; Back to Dashboard
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{team.name}</h1>
          {team.description && (
            <p className="mt-1 text-slate-500">{team.description}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/teams/${team.id}/edit`}>
            <Button variant="secondary">Edit Team</Button>
          </Link>
          <DeleteTeamButton teamId={team.id} teamName={team.name} />
        </div>
      </div>

      {/* Members section */}
      <Card padding="none">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Members ({team.members.length})
          </h2>
          <Link href={`/teams/${team.id}/members/new`}>
            <Button size="sm">Add Member</Button>
          </Link>
        </div>

        {team.members.length === 0 ? (
          <div className="px-6">
            <EmptyState
              title="No members yet"
              description="Add your first team member."
              actionLabel="Add Member"
              actionHref={`/teams/${team.id}/members/new`}
            />
          </div>
        ) : (
          <div className="px-6">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  <th className="py-3 pr-4 text-sm font-medium text-slate-500">Name</th>
                  <th className="py-3 pr-4 text-sm font-medium text-slate-500">Email</th>
                  <th className="py-3 pr-4 text-sm font-medium text-slate-500">Role</th>
                  <th className="py-3 text-sm font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {team.members.map((member) => (
                  <MemberRow
                    key={member.id}
                    id={member.id}
                    name={member.name}
                    email={member.email}
                    role={member.role}
                    teamId={team.id}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
