"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { teamSchema, validateId } from "@/lib/validations";

/* Create a new team owned by the current user */
export async function createTeam(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");

  const parsed = teamSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || "",
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const team = await prisma.team.create({
    data: { ...parsed.data, userId: session.userId },
  });

  revalidatePath("/dashboard");
  redirect(`/teams/${team.id}`);
}

/* Update an existing team — validates ID and verifies ownership before modifying */
export async function updateTeam(teamId: number, formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");

  const validTeamId = validateId(teamId);
  if (!validTeamId) notFound();

  const team = await prisma.team.findFirst({
    where: { id: validTeamId, userId: session.userId },
  });
  if (!team) notFound();

  const parsed = teamSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || "",
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await prisma.team.update({
    where: { id: validTeamId },
    data: parsed.data,
  });

  revalidatePath(`/teams/${validTeamId}`);
  revalidatePath("/dashboard");
  redirect(`/teams/${validTeamId}`);
}

/* Delete a team and all its members (cascade) — validates ID and verifies ownership */
export async function deleteTeam(teamId: number) {
  const session = await getSession();
  if (!session) redirect("/login");

  const validTeamId = validateId(teamId);
  if (!validTeamId) notFound();

  const team = await prisma.team.findFirst({
    where: { id: validTeamId, userId: session.userId },
  });
  if (!team) notFound();

  await prisma.team.delete({ where: { id: validTeamId } });

  revalidatePath("/dashboard");
  redirect("/dashboard");
}
