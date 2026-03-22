import Link from "next/link";
import Card from "./ui/Card";

/* Card component displayed on the dashboard grid for each team */

interface TeamCardProps {
  id: number;
  name: string;
  description: string;
  memberCount: number;
  createdAt: Date;
}

export default function TeamCard({ id, name, description, memberCount, createdAt }: TeamCardProps) {
  return (
    <Link href={`/teams/${id}`}>
      <Card className="hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer h-full">
        <div className="flex flex-col h-full">
          <h3 className="text-lg font-semibold text-slate-900 truncate">{name}</h3>
          {description && (
            <p className="mt-1 text-sm text-slate-500 line-clamp-2">{description}</p>
          )}
          <div className="mt-auto pt-4 flex items-center justify-between text-sm text-slate-400">
            <span>{memberCount} {memberCount === 1 ? "member" : "members"}</span>
            <span>{createdAt.toLocaleDateString()}</span>
          </div>
        </div>
      </Card>
    </Link>
  );
}
