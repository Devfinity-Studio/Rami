"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck,
  Camera,
  ChevronDown,
  Clock,
  CreditCard,
  FileText,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  ReceiptText,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { ScrollArea } from "@/components/ui/scroll-area";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [demoRoles, setDemoRoles] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("rami_sidebar_collapsed") === "true") {
        setSidebarCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rami_sidebar_collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function toggleGroup(groupName: string) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupName]: !prev[groupName],
    }));
  }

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

const GROUP_DOT_COLORS: Record<NavItem["group"], string> = {
  Core: "bg-blue-500",
  "CRM & Fleet": "bg-emerald-500",
  "Finance & Reports": "bg-amber-500",
  Administration: "bg-violet-500",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]?.slice(0, 2).toUpperCase() || "U";
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar (locked to viewport, collapsible to icon rail) */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out md:flex",
          sidebarCollapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center",
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-4",
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 text-sm font-bold text-white shadow-sm">
              R
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="block truncate text-base font-bold tracking-tight text-sidebar-foreground">
                  Rami Ops
                </span>
                <span className="block truncate text-[11px] font-medium text-muted-foreground">
                  Operations Suite
                </span>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleSidebarCollapsed}
              aria-label="Collapse sidebar to icons"
              className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        {sidebarCollapsed && (
          <div className="flex justify-center pb-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={toggleSidebarCollapsed}
                  aria-label="Expand sidebar"
                  className="h-9 w-9 text-muted-foreground hover:text-foreground"
                >
                  <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          </div>
        )}
        <Separator />

        <ScrollArea className="min-h-0 flex-1">
          <nav
            aria-label="Primary navigation"
            className="flex flex-col gap-3 p-3"
          >
            {NAV_GROUPS.map((groupName, groupIndex) => {
              const groupItems = visibleNavItems.filter(
                (item) => item.group === groupName,
              );
              if (groupItems.length === 0) return null;
              const isGroupCollapsed = Boolean(collapsedGroups[groupName]);
              const showItems = sidebarCollapsed || !isGroupCollapsed;

              return (
                <div key={groupName} className="space-y-1">
                  {sidebarCollapsed ? (
                    groupIndex > 0 ? (
                      <div className="mx-auto my-1.5 h-px w-6 bg-border" />
                    ) : null
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupName)}
                      aria-expanded={!isGroupCollapsed}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            GROUP_DOT_COLORS[groupName],
                          )}
                          aria-hidden="true"
                        />
                        {groupName}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-200",
                          isGroupCollapsed && "-rotate-90",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  <AnimatePresence initial={false}>
                    {showItems && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        className="space-y-1 overflow-hidden"
                      >
                        {groupItems.map((item) => {
                          const Icon = item.icon;
                          const active = pathname === item.href;
                          const linkNode = (
                            <Link
                              key={item.href}
                              href={item.href}
                              aria-current={active ? "page" : undefined}
                              aria-label={item.label}
                              className={cn(
                                "relative flex min-h-[44px] items-center rounded-xl text-sm font-medium transition-colors",
                                sidebarCollapsed
                                  ? "justify-center px-0"
                                  : "gap-3 px-3",
                                active
                                  ? "text-primary-foreground"
                                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                              )}
                            >
                              {active && (
                                <motion.span
                                  layoutId="sidebar-active-pill"
                                  transition={{
                                    type: "spring",
                                    stiffness: 380,
                                    damping: 32,
                                  }}
                                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 shadow-sm"
                                />
                              )}
                              <Icon
                                className="relative z-10 h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              {!sidebarCollapsed && (
                                <span className="relative z-10 truncate">
                                  {item.label}
                                </span>
                              )}
                            </Link>
                          );

                          if (sidebarCollapsed) {
                            return (
                              <Tooltip key={item.href}>
                                <TooltipTrigger asChild>
                                  {linkNode}
                                </TooltipTrigger>
                                <TooltipContent side="right">
                                  {item.label}
                                </TooltipContent>
                              </Tooltip>
                            );
                          }
                          return linkNode;
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </nav>
        </ScrollArea>

        <Separator />
        <div className="shrink-0 p-3">
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Avatar className="h-9 w-9 cursor-default border border-indigo-200">
                    <AvatarFallback className="bg-gradient-to-br from-blue-600 to-violet-600 text-xs font-bold text-white">
                      {getInitials(session.user.fullName)}
                    </AvatarFallback>
                  </Avatar>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {session.user.fullName} ({session.user.roleName})
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={signingOut}
                    onClick={handleSignOut}
                    aria-label="Sign Out"
                    className="min-h-[44px] w-11"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {signingOut ? "Signing Out..." : "Sign Out"}
                </TooltipContent>
              </Tooltip>
            </div>
          ) : (
            <>
              <div className="mb-2 flex items-center gap-3 rounded-xl border border-border/70 bg-gradient-to-br from-slate-50 to-indigo-50/60 p-3 shadow-2xs">
                <Avatar className="h-9 w-9 shrink-0 border border-indigo-200">
                  <AvatarFallback className="bg-gradient-to-br from-blue-600 to-violet-600 text-xs font-bold text-white">
                    {getInitials(session.user.fullName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {session.user.fullName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {session.user.email}
                  </p>
                  <Badge
                    variant="secondary"
                    className="mt-1.5 bg-indigo-100 text-indigo-800 hover:bg-indigo-100"
                  >
                    {session.user.roleName}
                  </Badge>
                </div>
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
            </>
          )}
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
                    const isGroupCollapsed = Boolean(
                      collapsedGroups[groupName],
                    );
                    return (
                      <div key={groupName} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => toggleGroup(groupName)}
                          aria-expanded={!isGroupCollapsed}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:bg-secondary hover:text-foreground"
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                GROUP_DOT_COLORS[groupName],
                              )}
                              aria-hidden="true"
                            />
                            {groupName}
                          </span>
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 transition-transform duration-200",
                              isGroupCollapsed && "-rotate-90",
                            )}
                            aria-hidden="true"
                          />
                        </button>
                        {!isGroupCollapsed &&
                          groupItems.map((item) => {
                            const Icon = item.icon;
                            const active = pathname === item.href;
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                aria-current={active ? "page" : undefined}
                                onClick={() => setMobileMenuOpen(false)}
                                className={cn(
                                  "flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors",
                                  active
                                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm"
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
        <main
          id="main-content"
          className="flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-6 lg:p-8 lg:pb-8"
        >
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="mx-auto w-full max-w-[1440px]"
          >
            {typeof children === "function" ? children(session) : children}
          </motion.div>
        </main>

        {/* Mobile Sticky Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-card/95 px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.08)] backdrop-blur-md md:hidden"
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
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[52px] min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-semibold transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-indicator"
                    className="absolute inset-x-2 top-0.5 h-1 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600"
                  />
                )}
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            aria-label="Open more navigation"
            onClick={() => setMobileMenuOpen(true)}
            className="flex min-h-[52px] min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
