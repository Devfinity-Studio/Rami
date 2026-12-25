"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import {
  ArrowLeft,
  Building2,
  Download,
  Droplets,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { trpc } from "@/lib/trpc/client";
import type { DocumentCategory } from "@/server/db/schema/documents";

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  NATIONAL_ID: "National ID",
  PASSPORT: "Passport",
  DRIVERS_LICENSE: "Driver's License",
  EMPLOYMENT_CONTRACT: "Employment Contract",
  MEDICAL_INSURANCE: "Medical / Insurance",
  AADHAR_CARD: "Aadhar Card",
  PAN_CARD: "PAN Card",
  TENTH_MARKSHEET: "10th Marksheet",
  TWELFTH_MARKSHEET: "12th Marksheet",
  HEALTH_REPORT: "Health Report",
  OTHER: "Other",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function EmployeeDetailContent({ session }: { session: AppSessionData }) {
  const params = useParams<{ id: string }>();
  const employeeId = params.id;

  const canView = session.permissions.admin_rbac?.canView === true;
  const canEdit = session.permissions.admin_rbac?.canEdit === true;
  const canViewDocs = session.permissions.documents?.canView === true;

  const utils = trpc.useUtils();

  const employeeQuery = trpc.employees.getById.useQuery(
    { id: employeeId },
    { enabled: canView && Boolean(employeeId) },
  );

  const docsQuery = trpc.documents.list.useQuery(
    { employeeId },
    { enabled: canViewDocs && Boolean(employeeId) },
  );

  const supervisorId = employeeQuery.data?.supervisorId ?? null;
  const supervisorQuery = trpc.employees.getById.useQuery(
    { id: supervisorId ?? "" },
    { enabled: canView && Boolean(supervisorId) },
  );

  const docs = useMemo(() => docsQuery.data ?? [], [docsQuery.data]);

  async function handleOpenDoc(
    documentId: string,
    disposition: "inline" | "attachment",
  ) {
    try {
      const res = await utils.documents.getDownloadUrl.fetch({
        id: documentId,
        disposition,
      });
      if (disposition === "attachment") {
        const a = document.createElement("a");
        a.href = res.downloadUrl;
        a.download = res.fileName;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load document.",
      );
    }
  }

  if (!canView) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view employee profiles.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (employeeQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading employee profile...
      </div>
    );
  }

  if (employeeQuery.error || !employeeQuery.data) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="text-lg text-destructive">
            Employee Not Found
          </CardTitle>
          <CardDescription>
            {employeeQuery.error?.message ??
              "Could not load this employee profile."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/admin/employees">Back to Employees</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const emp = employeeQuery.data;
  const initials = emp.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const workLocationLabel =
    emp.workLocationType === "REMOTE"
      ? "Remote"
      : emp.workLocationType === "HYBRID"
        ? "Hybrid"
        : "On-Site";

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          asChild
          className="-ml-2 w-fit h-9 px-2 text-muted-foreground"
        >
          <Link href="/admin/employees">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Employees
          </Link>
        </Button>

        {canEdit && (
          <Button asChild className="min-h-[44px] gap-2">
            <Link href={`/admin/employees/${emp.id}/edit`}>
              <Pencil className="h-4 w-4" />
              Edit Employee
            </Link>
          </Button>
        )}
      </div>

      {/* Hero Profile Card */}
      <Card className="border-indigo-100 bg-gradient-to-br from-white via-white to-indigo-50/40 shadow-sm">
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <Avatar className="h-16 w-16 shrink-0 border-2 border-indigo-200">
              {emp.profilePhotoUrl && (
                <AvatarImage src={emp.profilePhotoUrl} alt={emp.fullName} />
              )}
              <AvatarFallback className="bg-gradient-to-br from-blue-600 to-indigo-600 text-lg font-bold text-white">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {emp.fullName}
                </h1>
                {emp.employeeCode && (
                  <Badge variant="outline" className="font-mono">
                    {emp.employeeCode}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{emp.roleName}</Badge>
                <Badge
                  variant={
                    emp.status === "SUSPENDED" ? "destructive" : "default"
                  }
                >
                  {emp.status === "SUSPENDED" ? "Suspended" : "Active"}
                </Badge>
                <Badge variant="outline" className="gap-1">
                  <Building2 className="h-3 w-3" />
                  {workLocationLabel}
                </Badge>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Details Grid */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contact &amp; Personal Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="font-medium">{emp.email}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{emp.phone ?? "No phone number provided"}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Droplets className="h-4 w-4 shrink-0 text-rose-500" />
              <span>
                Blood Group:{" "}
                <span className="font-medium">
                  {emp.bloodGroup ?? "Not specified"}
                </span>
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{emp.address ?? "No residential address provided"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reporting &amp; Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center gap-2.5">
              <UserCheck className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Supervisor:{" "}
                {supervisorQuery.data ? (
                  <Link
                    href={`/admin/employees/${supervisorQuery.data.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {supervisorQuery.data.fullName}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">None assigned</span>
                )}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              Joined: {new Date(emp.createdAt).toLocaleDateString()}
            </div>
            <div className="text-xs text-muted-foreground">
              Last Login:{" "}
              {emp.lastLoginAt
                ? new Date(emp.lastLoginAt).toLocaleString()
                : "Never"}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Linked Documents */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Employee Documents ({docs.length})
              </CardTitle>
              <CardDescription>
                View or download onboarding PDFs linked to {emp.fullName}.
              </CardDescription>
            </div>
            {canEdit && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-[40px]"
              >
                <Link href={`/admin/employees/${emp.id}/edit`}>
                  Manage / Upload PDFs
                </Link>
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {docsQuery.isLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading documents...
            </div>
          ) : docs.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No documents uploaded for this employee yet.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {docs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3.5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {doc.fileName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="secondary" className="text-[11px]">
                          {CATEGORY_LABELS[doc.category] ?? doc.category}
                        </Badge>
                        <span>{formatBytes(doc.fileSizeBytes)}</span>
                        <span>· v{doc.version}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleOpenDoc(doc.id, "inline")}
                      className="min-h-[38px] gap-1"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleOpenDoc(doc.id, "attachment")}
                      className="min-h-[38px] gap-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function EmployeeDetailPage() {
  return (
    <AppShell title="Employee Profile">
      {(session) => <EmployeeDetailContent session={session} />}
    </AppShell>
  );
}
