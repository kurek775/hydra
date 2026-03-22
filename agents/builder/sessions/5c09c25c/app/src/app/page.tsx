import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

/* Landing page — redirects to dashboard if authenticated, otherwise to login */
export default async function HomePage() {
  const session = await getSession();

  if (session) {
    redirect("/dashboard");
  } else {
    redirect("/login");
  }
}
