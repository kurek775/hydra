"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { memberSchema, validateId } from "@/lib/validations";

/* Add a new member to a team — validates IDs and verifies team ownership */
export async function addMember(teamId: number, formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");

  const validTeamId = validateId(teamId);
  if (!validTeamId) notFound();

  const team = await prisma.team.findFirst({
    where: { id: validTeamId, userId: session.userId },
  });
  if (!team) notFound();

  const parsed = memberSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await prisma.member.create({
    data: { ...parsed.data, teamId: validTeamId },
  });

  revalidatePath(`/teams/${validTeamId}`);
  redirect(`/teams/${validTeamId}`);
}

/* Update an existing member — validates IDs, verifies team ownership and member belongs to team */
export async function updateMember(
  teamId: number,
  memberId: number,
  formData: FormData
) {
  const session = await getSession();
  if (!session) redirect("/login");

  const validTeamId = validateId(teamId);
  const validMemberId = validateId(memberId);
  if (!validTeamId || !validMemberId) notFound();

  const team = await prisma.team.findFirst({
    where: { id: validTeamId, userId: session.userId },
  });
  if (!team) notFound();

  const member = await prisma.member.findFirst({
    where: { id: validMemberId, teamId: validTeamId },
  });
  if (!member) notFound();

  const parsed = memberSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await prisma.member.update({
    where: { id: validMemberId },
    data: parsed.data,
  });

  revalidatePath(`/teams/${validTeamId}`);
  redirect(`/teams/${validTeamId}`);
}

/* Remove a member from a team — validates IDs, verifies team ownership and member belongs to team */
export async function removeMember(teamId: number, memberId: number) {
  const session = await getSession();
  if (!session) redirect("/login");

  const validTeamId = validateId(teamId);
  const validMemberId = validateId(memberId);
  if (!validTeamId || !validMemberId) notFound();

  const team = await prisma.team.findFirst({
    where: { id: validTeamId, userId: session.userId },
  });
  if (!team) notFound();

  const member = await prisma.member.findFirst({
    where: { id: validMemberId, teamId: validTeamId },
  });
  if (!member) notFound();

  await prisma.member.delete({ where: { id: validMemberId } });

  revalidatePath(`/teams/${validTeamId}`);
  redirect(`/teams/${validTeamId}`);
}
