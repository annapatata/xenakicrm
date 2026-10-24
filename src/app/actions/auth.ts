"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import * as z from "zod";
import { clientFor } from "@/lib/db";
import { createSession, deleteSession } from "@/lib/session";

const LoginSchema = z.object({
  email: z.email({ error: "Μη έγκυρο email." }).trim().toLowerCase(),
  password: z.string().min(1, { error: "Συμπληρώστε τον κωδικό." }),
});

export type LoginState = { error?: string; email?: string } | undefined;

export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, email };
  }

  // Each space has its own logins; the same email may exist in both with different passwords
  for (const space of ["main", "website"] as const) {
    const user = await clientFor(space).user.findUnique({ where: { email: parsed.data.email } });
    if (user?.active && (await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      await createSession(user.id, user.role, space);
      redirect("/");
    }
  }
  return { error: "Λάθος email ή κωδικός.", email };
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
