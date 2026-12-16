import { changeAdminProfile, requireAdmin } from "@/application/admin";
import { NextResponse } from "next/server";
import { z } from "zod";
const UpdateAdminProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(10).max(128).optional(),
});

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ profile: auth.profile });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = UpdateAdminProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const result = await changeAdminProfile(auth, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ profile: result.profile });
}
