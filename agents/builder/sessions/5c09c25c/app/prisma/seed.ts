import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

/* Guard against running seed in production */
if (process.env.NODE_ENV === "production") {
  console.error("ERROR: Seed script must not run in production. Aborting.");
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  /* Create a demo user with password "Password1!" */
  const passwordHash = await hash("Password1!", 12);

  const user = await prisma.user.upsert({
    where: { email: "demo@example.com" },
    update: {},
    create: {
      email: "demo@example.com",
      passwordHash,
    },
  });

  /* Create sample teams */
  const engineering = await prisma.team.create({
    data: {
      name: "Engineering",
      description: "Core product engineering team",
      userId: user.id,
    },
  });

  const design = await prisma.team.create({
    data: {
      name: "Design",
      description: "Product design and UX team",
      userId: user.id,
    },
  });

  /* Add members to engineering team */
  await prisma.member.createMany({
    data: [
      {
        name: "Alice Johnson",
        email: "alice@example.com",
        role: "admin",
        teamId: engineering.id,
      },
      {
        name: "Bob Smith",
        email: "bob@example.com",
        role: "member",
        teamId: engineering.id,
      },
      {
        name: "Charlie Brown",
        email: "charlie@example.com",
        role: "member",
        teamId: engineering.id,
      },
    ],
  });

  /* Add members to design team */
  await prisma.member.createMany({
    data: [
      {
        name: "Diana Prince",
        email: "diana@example.com",
        role: "admin",
        teamId: design.id,
      },
      {
        name: "Eve Adams",
        email: "eve@example.com",
        role: "member",
        teamId: design.id,
      },
    ],
  });

  console.log("Seed data created successfully");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
