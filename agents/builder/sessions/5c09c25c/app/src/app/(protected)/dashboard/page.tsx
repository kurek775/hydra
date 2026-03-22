import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import TeamCard from "@/components/TeamCard";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/Button";

/* Dashboard page — lists all teams owned by the current user */
export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const teams = await prisma.team.findMany({
    where: { userId: session.userId },
    include: { _count: { select: { members: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">My Teams</h1>
        <Link href="/teams/new">
          <Button>New Team</Button>
        </Link>
      </div>

      {teams.length === 0 ? (
        <EmptyState
          title="No teams yet"
          description="Create your first team to get started."
          actionLabel="Create Team"
          actionHref="/teams/new"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((team) => (
            <TeamCard
              key={team.id}
              id={team.id}
              name={team.name}
              description={team.description}
              memberCount={team._count.members}
              createdAt={team.createdAt}
            />
          ))}
        </div>
      )}
    </div>
  );
}
