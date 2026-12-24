import { NextResponse } from "next/server";
import { getAuthContext } from "@/server/auth/context";
import { getRolePermissions } from "@/server/auth/rbac";

export async function GET(req: Request) {
  const user = await getAuthContext(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const permissions = await getRolePermissions(user.roleId);

  return NextResponse.json({
    user: {
      id: user.id,
      employeeCode: user.employeeCode,
      email: user.email,
      fullName: user.fullName,
      roleId: user.roleId,
      roleName: user.roleName,
      isSystemRole: user.isSystemRole,
      status: user.status,
    },
    permissions,
  });
}
