"use server";

import { getCurrentUser, login, logout } from "@/lib/auth";
import { recordAuthEvent } from "@/server/services/audit.service";
import { redirect } from "next/navigation";

export async function loginAction(formData: FormData) {
  const email = (formData.get("email") as string | null) ?? "";
  const password = (formData.get("password") as string | null) ?? "";
  const isDemoStr = formData.get("isDemo") as string | null;
  const isDemo = isDemoStr === "true";
  const cleanEmail = email.toLowerCase().trim();

  if (!cleanEmail) {
    await recordAuthEvent({
      eventType: "LOGIN_FAILED",
      emailAttempted: null,
      failureReason: "missing_email",
      isDemo,
    });
    redirect("/login?error=missing_email");
  }

  if (!isDemo && !password) {
    await recordAuthEvent({
      eventType: "LOGIN_FAILED",
      emailAttempted: cleanEmail,
      failureReason: "missing_password",
      isDemo,
    });
    redirect("/login?error=missing_password");
  }

  const result = await login(cleanEmail, password, isDemo);

  if (!result || "error" in result) {
    const errCode = result && "error" in result ? result.error : "email_not_found";
    await recordAuthEvent({
      eventType: "LOGIN_FAILED",
      emailAttempted: cleanEmail,
      failureReason: errCode,
      isDemo,
    });
    redirect(`/login?error=${errCode}`);
  }

  const user = result;
  await recordAuthEvent({
    eventType: "LOGIN_SUCCESS",
    userId: user.id,
    emailAttempted: user.email,
    role: user.role,
    isDemo: user.isDemo,
  });

  // Redirect based on role
  if (user.role === "ADMIN") {
    redirect("/admin");
  } else if (user.role === "COORDINATOR") {
    redirect("/coordinacion");
  } else {
    redirect("/per");
  }
}

export async function logoutAction() {
  const user = await getCurrentUser();
  if (user) {
    await recordAuthEvent({
      eventType: "LOGOUT",
      userId: user.id,
      emailAttempted: user.email,
      role: user.role,
      isDemo: user.isDemo,
    });
  }
  await logout();
  redirect("/login");
}
