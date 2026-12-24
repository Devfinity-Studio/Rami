"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck,
  Camera,
  Clock,
  CreditCard,
  FileText,
  FolderLock,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Percent,
  ReceiptText,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { OfflineSyncBanner } from "@/components/mobile/offline-sync-banner";
import type { RbacModule } from "@/server/db/schema";

export interface SessionUser {
  id: string;
  employeeCode: string | null;
  email: string;
  fullName: string;
  roleId: string;
  roleName: string;
  isSystemRole: boolean;
  status: "ACTIVE" | "SUSPENDED";
}

export interface ModulePermissionState {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  scope: "own" | "all";
}

export type PermissionMatrix = Record<RbacModule, ModulePermissionState>;

export interface AppSessionData {
  user: SessionUser;
  permissions: PermissionMatrix;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  group: "Core" | "CRM & Fleet" | "Finance & Reports" | "Administration";
  requiredModule?: RbacModule;
  requiredScope?: "all" | "own";
}

const NAV_GROUPS: Array<NavItem["group"]> = [
  "Core",
  "CRM & Fleet",
  "Finance & Reports",
  "Administration",
];

const NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/",
    icon: LayoutDashboard,
    group: "Core",
  },
  {
    label: "Attendance",
    href: "/attendance",
    icon: Clock,
    group: "Core",
    requiredModule: "attendance",
    requiredScope: "own",
  },
  {
    label: "Team Attendance",
    href: "/admin/attendance",
    icon: CalendarCheck,
    group: "Core",
    requiredModule: "attendance",
    requiredScope: "all",
  },
  {
    label: "Supervisor Attendance",
    href: "/supervisor/attendance",
    icon: Camera,
    group: "Core",
    requiredModule: "attendance",
  },
  {
    label: "Live Field View",
    href: "/admin/live-map",
    icon: MapPin,
    group: "Core",
    requiredModule: "location",
    requiredScope: "all",
  },
  {
    label: "Leads",
    href: "/crm/leads",
    icon: Briefcase,
    group: "CRM & Fleet",
    requiredModule: "crm",
  },
  {
    label: "Customers",
    href: "/crm/customers",
    icon: Building2,
    group: "CRM & Fleet",
    requiredModule: "crm",
  },
  {
    label: "Fleet",
    href: "/fleet",
    icon: Truck,
    group: "CRM & Fleet",
    requiredModule: "fleet",
  },
  {
    label: "Loans",
    href: "/loans",
    icon: Landmark,
    group: "Finance & Reports",
    requiredModule: "loans",
  },
  {
    label: "Shares",
    href: "/shares",
    icon: Percent,
    group: "Finance & Reports",
    requiredModule: "shares",
  },
  {
    label: "Payroll",
    href: "/payroll",
    icon: ReceiptText,
    group: "Finance & Reports",
    requiredModule: "payroll",
  },
  {
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    group: "Finance & Reports",
    requiredModule: "reports",
  },
  {
    label: "Bills & Payments",
    href: "/bills",
    icon: CreditCard,
    group: "Finance & Reports",
    requiredModule: "crm",
  },
  {
    label: "Documents",
    href: "/documents",
    icon: FolderLock,
    group: "Administration",
    requiredModule: "documents",
  },
  {
    label: "Roles & RBAC",
    href: "/admin/roles",
    icon: ShieldCheck,
    group: "Administration",
    requiredModule: "admin_rbac",
  },
  {
    label: "Employees",
    href: "/admin/employees",
    icon: Users,
    group: "Administration",
    requiredModule: "admin_rbac",
  },
  {
    label: "Audit Log",
    href: "/admin/audit-log",
    icon: FileText,
    group: "Administration",
    requiredModule: "admin_rbac",
  },
  {
    label: "Settings",
    href: "/admin/settings",
    icon: Settings,
    group: "Administration",
    requiredModule: "admin_rbac",
    requiredScope: "all",
  },
];

interface AppShellProps {
  title?: string;
  children:
    | React.ReactNode
    | ((session: AppSessionData) => React.ReactNode);
}

export function AppShell({ title = "Rami Operations", children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<AppSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoRoles, setDemoRoles] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const [meRes, rolesRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/auth/demo-role", { cache: "no-store" }).catch(() => null),
        ]);
        if (!meRes.ok) {
          if (!cancelled) {
            router.replace("/login");
          }
          return;
        }
        const data = (await meRes.json()) as AppSessionData;
        if (!cancelled) {
          setSession(data);
        }
        if (rolesRes?.ok) {
          const rolesData = (await rolesRes.json()) as {
            enabled?: boolean;
            roles?: Array<{ id: string; name: string }>;
          };
          if (!cancelled && rolesData.enabled && rolesData.roles) {
            setDemoRoles(rolesData.roles);
          }
        }
      } catch {
        if (!cancelled) {
          router.replace("/login");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSwitchDemoRole = useCallback(async (roleId: string) => {
    setSwitchingRole(true);
    try {
      const res = await fetch("/api/auth/demo-role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId }),
      });
      if (res.ok) {
        toast.success("Switched active role");
        window.location.reload();
      } else {
        toast.error("Failed to switch role");
      }
    } catch {
      toast.error("Failed to switch role");
    } finally {
      setSwitchingRole(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out");
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Failed to sign out");
    } finally {
      setSigningOut(false);
    }
  }, [router]);

  const visibleNavItems = useMemo(() => {
    if (!session) return [];
    return NAV_ITEMS.filter((item) => {
      if (!item.requiredModule) return true;
      const perm = session.permissions[item.requiredModule];
      if (perm?.canView !== true) return false;
      if (item.requiredScope && perm.scope !== item.requiredScope) {
        return false;
      }
      return true;
    });
  }, [session]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-[256px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-2xs">
            R
          </div>
          <div className="min-w-0">
            <span className="block truncate text-base font-semibold tracking-tight text-sidebar-foreground">
              Rami Ops
            </span>
          </div>
        </div>
        <Separator />

        <nav
          aria-label="Primary navigation"
          className="flex flex-1 flex-col gap-4 overflow-y-auto p-3"
        >
          {NAV_GROUPS.map((groupName) => {
            const groupItems = visibleNavItems.filter(
              (item) => item.group === groupName,
            );
            if (groupItems.length === 0) return null;
            return (
              <div key={groupName} className="space-y-1">
                <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {groupName}
                </p>
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex min-h-[40px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                        active
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <Separator />
        <div className="p-3">
          <div className="mb-2 rounded-md bg-card p-3 shadow-2xs">
            <p className="truncate text-sm font-semibold text-foreground">
              {session.user.fullName}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {session.user.email}
            </p>
            <Badge variant="secondary" className="mt-2">
              {session.user.roleName}
            </Badge>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={signingOut}
            onClick={handleSignOut}
            className="min-h-[44px] w-full justify-start gap-2 text-sm"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{signingOut ? "Signing Out..." : "Sign Out"}</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop Top Bar */}
        <header className="hidden h-16 items-center justify-between border-b border-border bg-card px-6 md:flex">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <div className="flex items-center gap-3">
            {demoRoles.length > 0 && (
              <Select
                value={session.user.roleId}
                onValueChange={(val) => void handleSwitchDemoRole(val)}
                disabled={switchingRole}
              >
                <SelectTrigger
                  aria-label="Switch demo role"
                  className="min-h-[40px] w-[190px]"
                >
                  <SelectValue placeholder="Switch role" />
                </SelectTrigger>
                <SelectContent>
                  {demoRoles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      Role: {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Badge variant="secondary">{session.user.roleName}</Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] gap-2"
                >
                  <span className="max-w-[160px] truncate text-sm">
                    {session.user.fullName}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-semibold">
                      {session.user.fullName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {session.user.email}
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="min-h-[44px] cursor-pointer text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 flex min-h-[56px] items-center justify-between border-b border-border bg-card px-4 pt-[env(safe-area-inset-top)] md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Open navigation menu"
                  className="min-h-[44px] min-w-[44px]"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="flex w-[280px] flex-col p-0"
              >
                <SheetHeader className="shrink-0 border-b border-border p-4 text-left">
                  <SheetTitle className="text-base font-semibold">
                    Rami Operations
                  </SheetTitle>
                  <SheetDescription className="text-xs">
                    {session.user.fullName} · {session.user.roleName}
                  </SheetDescription>
                  {demoRoles.length > 0 && (
                    <div className="pt-2">
                      <Select
                        value={session.user.roleId}
                        onValueChange={(val) => void handleSwitchDemoRole(val)}
                        disabled={switchingRole}
                      >
                        <SelectTrigger
                          aria-label="Switch mobile demo role"
                          className="min-h-[44px] w-full"
                        >
                          <SelectValue placeholder="Switch role" />
                        </SelectTrigger>
                        <SelectContent>
                          {demoRoles.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              Role: {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </SheetHeader>
                <nav
                  aria-label="Mobile drawer navigation"
                  className="flex flex-1 flex-col gap-3 overflow-y-auto p-3"
                >
                  {NAV_GROUPS.map((groupName) => {
                    const groupItems = visibleNavItems.filter(
                      (item) => item.group === groupName,
                    );
                    if (groupItems.length === 0) return null;
                    return (
                      <div key={groupName} className="space-y-1">
                        <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                          {groupName}
                        </p>
                        {groupItems.map((item) => {
                          const Icon = item.icon;
                          const active = pathname === item.href;
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              onClick={() => setMobileMenuOpen(false)}
                              className={cn(
                                "flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                                active
                                  ? "bg-primary text-primary-foreground"
                                  : "text-foreground hover:bg-secondary",
                              )}
                            >
                              <Icon
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    );
                  })}
                </nav>
                <Separator />
                <div className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={signingOut}
                    onClick={handleSignOut}
                    className="min-h-[44px] w-full justify-start gap-2 text-destructive"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>{signingOut ? "Signing Out..." : "Sign Out"}</span>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
            <h1 className="truncate text-base font-semibold">{title}</h1>
          </div>
          <Badge variant="secondary" className="shrink-0">
            {session.user.roleName}
          </Badge>
        </header>

        {/* Offline & Pending Sync Banner */}
        <OfflineSyncBanner />

        {/* Page Body */}
        <main className="flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-6 lg:p-8 lg:pb-8">
          <div className="mx-auto w-full max-w-[1440px]">
            {typeof children === "function" ? children(session) : children}
          </div>
        </main>

        {/* Mobile Sticky Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-card/95 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
        >
          {[
            { label: "Overview", href: "/", icon: LayoutDashboard },
            {
              label: "Attendance",
              href:
                session.permissions.attendance?.scope === "all"
                  ? "/admin/attendance"
                  : "/attendance",
              icon: Clock,
            },
            { label: "Leads", href: "/crm/leads", icon: Briefcase },
            { label: "Fleet", href: "/fleet", icon: Truck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
