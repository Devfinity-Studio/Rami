"use client";

import { useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { openExternalOrBrowser } from "@/lib/mobile/capacitor-files";
import { trpc } from "@/lib/trpc/client";
import type { DocumentCategory } from "@/server/db/schema/documents";
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  type ExpiryBucket,
} from "@/server/lib/storage";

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

const CATEGORY_OPTIONS: Array<{ value: DocumentCategory; label: string }> = [
  { value: "NATIONAL_ID", label: "National ID" },
  { value: "PASSPORT", label: "Passport" },
  { value: "DRIVERS_LICENSE", label: "Driver's License" },
  { value: "EMPLOYMENT_CONTRACT", label: "Employment Contract" },
  { value: "MEDICAL_INSURANCE", label: "Medical / Insurance" },
  { value: "AADHAR_CARD", label: "Aadhar Card" },
  { value: "PAN_CARD", label: "PAN Card" },
  { value: "TENTH_MARKSHEET", label: "10th Marksheet" },
  { value: "TWELFTH_MARKSHEET", label: "12th Marksheet" },
  { value: "HEALTH_REPORT", label: "Health Report" },
  { value: "MEDICAL_INSURANCE", label: "Medical / Insurance" },
  { value: "OTHER", label: "Other" },
];

type ExpiryStatusFilter = "ALL" | "expired" | "7d" | "15d" | "30d" | "valid";

interface DocumentItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  uploadedById: string | null;
  category: DocumentCategory;
  fileName: string;
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
  version: number;
  isLatest: boolean;
  replacedById: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiryBucket: ExpiryBucket;
  daysUntilExpiry: number | null;
}

interface PreviewState {
  id: string;
  fileName: string;
  mimeType: string;
  category: DocumentCategory;
  version: number;
  expiryBucket: ExpiryBucket;
  daysUntilExpiry: number | null;
  downloadUrl: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString();
}

function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function parseDateInput(value: string): Date | null {
  if (!value.trim()) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function ExpiryBadge({
  bucket,
  days,
}: {
  bucket: ExpiryBucket;
  days: number | null;
}) {
  if (bucket === "expired") {
    const label =
      days !== null && days < 0
        ? `Expired (${Math.abs(days)}d ago)`
        : "Expired";
    return <Badge variant="destructive">{label}</Badge>;
  }
  if (bucket === "7d") {
    return (
      <Badge
        variant="outline"
        className="border-red-300 bg-red-50 text-red-700"
      >
        Expiring in 7d ({days ?? 0}d)
      </Badge>
    );
  }
  if (bucket === "15d") {
    return (
      <Badge
        variant="outline"
        className="border-amber-300 bg-amber-50 text-amber-800"
      >
        Expiring in 15d ({days ?? 0}d)
      </Badge>
    );
  }
  if (bucket === "30d") {
    return (
      <Badge variant="secondary">Expiring in 30d ({days ?? 0}d)</Badge>
    );
  }
  if (bucket === "valid") {
    return <Badge variant="outline">Valid</Badge>;
  }
  return <Badge variant="outline">No Expiry</Badge>;
}

function DocumentsWorkspace({ session }: { session: AppSessionData }) {
  const docPerms = session.permissions.documents;
  const canView = docPerms?.canView === true;
  const canCreate = docPerms?.canCreate === true;
  const canEdit = docPerms?.canEdit === true;
  const canDelete = docPerms?.canDelete === true;
  const scope = docPerms?.scope ?? "own";
  const canViewEmployees =
    scope === "all" && session.permissions.admin_rbac?.canView === true;

  // Filters
  const [search, setSearch] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryStatusFilter>("ALL");

  // Upload / Replace Dialog
  const [uploadOpen, setUploadOpen] = useState(false);
  const [replacingDoc, setReplacingDoc] = useState<DocumentItem | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    session.user.id,
  );
  const [selectedCategory, setSelectedCategory] =
    useState<DocumentCategory>("NATIONAL_ID");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [issuedAtStr, setIssuedAtStr] = useState("");
  const [expiresAtStr, setExpiresAtStr] = useState("");
  const [notes, setNotes] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  // Preview Dialog
  const [previewState, setPreviewState] = useState<PreviewState | null>(null);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);

  const utils = trpc.useUtils();

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && canViewEmployees,
  });

  const documentsQuery = trpc.documents.list.useQuery(
    {
      employeeId:
        scope === "all" && employeeFilter !== "ALL"
          ? employeeFilter
          : undefined,
      category:
        categoryFilter !== "ALL"
          ? (categoryFilter as DocumentCategory)
          : undefined,
      expiryStatus: expiryFilter !== "ALL" ? expiryFilter : undefined,
      search: search.trim() || undefined,
    },
    {
      enabled: canView,
    },
  );

  const getUploadUrlMutation = trpc.documents.getUploadUrl.useMutation();
  const confirmUploadMutation = trpc.documents.confirmUpload.useMutation();
  const replaceDocumentMutation = trpc.documents.replaceDocument.useMutation();
  const deleteMutation = trpc.documents.delete.useMutation();

  const documentsList = useMemo(
    () => (documentsQuery.data ?? []) as DocumentItem[],
    [documentsQuery.data],
  );

  const employeeOptions = useMemo(() => {
    if (employeesQuery.data && employeesQuery.data.length > 0) {
      return employeesQuery.data.map((emp) => ({
        id: emp.id,
        fullName: emp.fullName,
        employeeCode: emp.employeeCode,
      }));
    }
    const map = new Map<
      string,
      { id: string; fullName: string; employeeCode: string | null }
    >();
    map.set(session.user.id, {
      id: session.user.id,
      fullName: session.user.fullName,
      employeeCode: session.user.employeeCode,
    });
    for (const doc of documentsList) {
      if (!map.has(doc.employeeId)) {
        map.set(doc.employeeId, {
          id: doc.employeeId,
          fullName: doc.employeeName,
          employeeCode: doc.employeeCode,
        });
      }
    }
    return Array.from(map.values());
  }, [
    documentsList,
    employeesQuery.data,
    session.user.employeeCode,
    session.user.fullName,
    session.user.id,
  ]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    (scope === "all" && employeeFilter !== "ALL") ||
    categoryFilter !== "ALL" ||
    expiryFilter !== "ALL";

  function clearFilters() {
    setSearch("");
    setEmployeeFilter("ALL");
    setCategoryFilter("ALL");
    setExpiryFilter("ALL");
  }

  function validateClientFile(file: File | null): string | null {
    if (!file) {
      return "Please select a file to upload.";
    }
    const isAllowedMime = (
      ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]
    ).includes(file.type);
    if (
      !isAllowedMime ||
      file.size <= 0 ||
      file.size > MAX_DOCUMENT_SIZE_BYTES
    ) {
      return "Only PDF, JPEG, PNG, and WEBP files up to 10 MB are allowed.";
    }
    return null;
  }

  function openCreateDialog() {
    setReplacingDoc(null);
    setSelectedEmployeeId(
      scope === "all" && employeeFilter !== "ALL"
        ? employeeFilter
        : session.user.id,
    );
    setSelectedCategory("NATIONAL_ID");
    setSelectedFile(null);
    setFileError(null);
    setIssuedAtStr("");
    setExpiresAtStr("");
    setNotes("");
    setUploadOpen(true);
  }

  function openReplaceDialog(doc: DocumentItem) {
    setReplacingDoc(doc);
    setSelectedEmployeeId(doc.employeeId);
    setSelectedCategory(doc.category);
    setSelectedFile(null);
    setFileError(null);
    setIssuedAtStr(toDateInputValue(doc.issuedAt));
    setExpiresAtStr(toDateInputValue(doc.expiresAt));
    setNotes(doc.notes ?? "");
    setUploadOpen(true);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (file) {
      setFileError(validateClientFile(file));
    } else {
      setFileError(null);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateClientFile(selectedFile);
    if (validationError || !selectedFile) {
      setFileError(validationError);
      return;
    }

    setIsUploading(true);
    try {
      const targetEmployeeId =
        scope === "own"
          ? session.user.id
          : replacingDoc
            ? replacingDoc.employeeId
            : selectedEmployeeId;

      const { uploadUrl, storageKey } =
        await getUploadUrlMutation.mutateAsync({
          employeeId: targetEmployeeId,
          fileName: selectedFile.name,
          mimeType: selectedFile.type,
          fileSizeBytes: selectedFile.size,
        });

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": selectedFile.type,
        },
        body: selectedFile,
      });

      if (!putRes.ok) {
        throw new Error("Failed to upload file bytes to storage.");
      }

      const issuedAt = parseDateInput(issuedAtStr);
      const expiresAt = parseDateInput(expiresAtStr);
      const cleanNotes = notes.trim() || null;

      if (replacingDoc) {
        await replaceDocumentMutation.mutateAsync({
          documentId: replacingDoc.id,
          fileName: selectedFile.name,
          storageKey,
          mimeType: selectedFile.type,
          fileSizeBytes: selectedFile.size,
          issuedAt,
          expiresAt,
          notes: cleanNotes,
        });
        toast.success("New document version saved");
      } else {
        await confirmUploadMutation.mutateAsync({
          employeeId: targetEmployeeId,
          category: selectedCategory,
          fileName: selectedFile.name,
          storageKey,
          mimeType: selectedFile.type,
          fileSizeBytes: selectedFile.size,
          issuedAt,
          expiresAt,
          notes: cleanNotes,
        });
        toast.success("Document uploaded");
      }

      setUploadOpen(false);
      await Promise.all([
        utils.documents.list.invalidate(),
        utils.documents.getExpiryAlerts.invalidate(),
      ]);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to upload document.",
      );
    } finally {
      setIsUploading(false);
    }
  }

  async function handlePreview(doc: DocumentItem) {
    setLoadingActionId(doc.id);
    try {
      const res = await utils.documents.getDownloadUrl.fetch({
        id: doc.id,
        disposition: "inline",
      });
      setPreviewState({
        id: doc.id,
        fileName: res.fileName,
        mimeType: res.mimeType,
        category: doc.category,
        version: doc.version,
        expiryBucket: doc.expiryBucket,
        daysUntilExpiry: doc.daysUntilExpiry,
        downloadUrl: res.downloadUrl,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to load document preview.",
      );
    } finally {
      setLoadingActionId(null);
    }
  }

  async function handleDownload(docId: string, fallbackName: string) {
    setLoadingActionId(docId);
    try {
      const res = await utils.documents.getDownloadUrl.fetch({
        id: docId,
        disposition: "attachment",
      });
      if (Capacitor.isNativePlatform()) {
        await openExternalOrBrowser(res.downloadUrl);
        return;
      }
      const link = document.createElement("a");
      link.href = res.downloadUrl;
      link.download = res.fileName || fallbackName;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to generate download link.",
      );
    } finally {
      setLoadingActionId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync({ id: deleteTarget.id });
      toast.success("Document deleted");
      setDeleteTarget(null);
      await Promise.all([
        utils.documents.list.invalidate(),
        utils.documents.getExpiryAlerts.invalidate(),
      ]);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete document.",
      );
    }
  }

  if (!canView) {
    return (
      <Card className="mx-auto max-w-lg border-border bg-card shadow-sm">
        <CardHeader>
          <div className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            <CardTitle className="text-xl font-semibold">
              Access Restricted
            </CardTitle>
          </div>
          <CardDescription>
            Your role does not have permission to view the Employee Document
            Vault.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">
            Employee Document Vault
          </h2>
          <p className="text-sm text-muted-foreground">
            {scope === "all"
              ? "Manage employee IDs, contracts, licenses, and expiry tracking across the company."
              : "View and manage your personal employee documents and expiry dates."}
          </p>
        </div>
        {canCreate && (
          <Button
            type="button"
            onClick={openCreateDialog}
            className="min-h-[44px] gap-2"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload Document
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search file name or employee..."
                aria-label="Search documents"
                className="min-h-[44px] pl-9"
              />
            </div>

            {scope === "all" && (
              <Select
                value={employeeFilter}
                onValueChange={setEmployeeFilter}
              >
                <SelectTrigger
                  aria-label="Filter by employee"
                  className="min-h-[44px]"
                >
                  <SelectValue placeholder="All Employees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Employees</SelectItem>
                  {employeeOptions.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.fullName}
                      {emp.employeeCode ? ` (${emp.employeeCode})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger
                aria-label="Filter by category"
                className="min-h-[44px]"
              >
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {CATEGORY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-2">
              <Select
                value={expiryFilter}
                onValueChange={(val) =>
                  setExpiryFilter(val as ExpiryStatusFilter)
                }
              >
                <SelectTrigger
                  aria-label="Filter by expiry status"
                  className="min-h-[44px] flex-1"
                >
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                  <SelectItem value="7d">Expiring in 7d</SelectItem>
                  <SelectItem value="15d">Expiring in 15d</SelectItem>
                  <SelectItem value="30d">Expiring in 30d</SelectItem>
                  <SelectItem value="valid">Valid</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearFilters}
                  className="min-h-[44px] shrink-0"
                >
                  Clear
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Documents List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-xl font-semibold">
                Active Documents
              </CardTitle>
              <CardDescription>
                {documentsQuery.isLoading
                  ? "Loading documents..."
                  : `${documentsList.length} document${documentsList.length === 1 ? "" : "s"}`}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {documentsQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Loading employee documents...
            </div>
          ) : documentsList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-secondary/30 px-4 py-12 text-center">
              <FolderLock
                className="mb-3 h-8 w-8 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="text-base font-semibold text-foreground">
                No documents found
              </h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Upload an employee document or clear your filters to see
                records.
              </p>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearFilters}
                  className="mt-4 min-h-[44px]"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Document</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Issued / Expiry</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {documentsList.map((doc) => {
                      const isActionBusy = loadingActionId === doc.id;
                      return (
                        <TableRow key={doc.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <FileText
                                className="h-4 w-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate font-medium text-foreground">
                                    {doc.fileName}
                                  </span>
                                  <Badge variant="secondary">
                                    v{doc.version}
                                  </Badge>
                                </div>
                                {doc.notes ? (
                                  <p className="truncate text-xs text-muted-foreground">
                                    {doc.notes}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium text-foreground">
                              {doc.employeeName}
                            </div>
                            {doc.employeeCode ? (
                              <div className="text-xs text-muted-foreground">
                                {doc.employeeCode}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {CATEGORY_LABELS[doc.category]}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <div className="text-xs text-muted-foreground">
                                Issued: {formatDate(doc.issuedAt)} · Expires:{" "}
                                {formatDate(doc.expiresAt)}
                              </div>
                              <ExpiryBadge
                                bucket={doc.expiryBucket}
                                days={doc.daysUntilExpiry}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {formatBytes(doc.fileSizeBytes)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isActionBusy}
                                onClick={() => void handlePreview(doc)}
                                className="min-h-[44px] min-w-[44px] gap-1"
                              >
                                <Eye className="h-4 w-4" aria-hidden="true" />
                                <span>Preview</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isActionBusy}
                                onClick={() =>
                                  void handleDownload(doc.id, doc.fileName)
                                }
                                className="min-h-[44px] min-w-[44px] gap-1"
                              >
                                <Download
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                <span>Download</span>
                              </Button>
                              {canEdit && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openReplaceDialog(doc)}
                                  className="min-h-[44px] min-w-[44px] gap-1"
                                >
                                  <RefreshCw
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                  <span>Replace</span>
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setDeleteTarget(doc)}
                                  className="min-h-[44px] min-w-[44px] text-destructive hover:text-destructive"
                                  aria-label={`Delete ${doc.fileName}`}
                                >
                                  <Trash2
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card Stack */}
              <div className="space-y-3 md:hidden">
                {documentsList.map((doc) => {
                  const isActionBusy = loadingActionId === doc.id;
                  return (
                    <Card key={doc.id} className="border-border bg-card">
                      <CardContent className="space-y-3 pt-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-semibold text-foreground">
                                {doc.fileName}
                              </span>
                              <Badge variant="secondary">v{doc.version}</Badge>
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {doc.employeeName}
                              {doc.employeeCode ? ` · ${doc.employeeCode}` : ""}
                            </p>
                          </div>
                          <Badge variant="outline">
                            {CATEGORY_LABELS[doc.category]}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>
                            Expires: {formatDate(doc.expiresAt)} ·{" "}
                            {formatBytes(doc.fileSizeBytes)}
                          </span>
                          <ExpiryBadge
                            bucket={doc.expiryBucket}
                            days={doc.daysUntilExpiry}
                          />
                        </div>

                        {doc.notes ? (
                          <p className="text-xs text-muted-foreground">
                            {doc.notes}
                          </p>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isActionBusy}
                            onClick={() => void handlePreview(doc)}
                            className="min-h-[44px] gap-1.5"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            Preview
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isActionBusy}
                            onClick={() =>
                              void handleDownload(doc.id, doc.fileName)
                            }
                            className="min-h-[44px] gap-1.5"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                            Download
                          </Button>
                          {canEdit && (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => openReplaceDialog(doc)}
                              className="min-h-[44px] gap-1.5"
                            >
                              <RefreshCw
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              Replace
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="destructive"
                              onClick={() => setDeleteTarget(doc)}
                              className="min-h-[44px] gap-1.5"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Upload / Replace Dialog */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {replacingDoc ? "Replace Document Version" : "Upload Document"}
            </DialogTitle>
            <DialogDescription>
              {replacingDoc
                ? `Uploading a new version of "${replacingDoc.fileName}" (v${replacingDoc.version} → v${replacingDoc.version + 1}).`
                : "Upload a PDF, JPEG, PNG, or WEBP file up to 10 MB."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="doc-employee">Employee</Label>
              {scope === "all" && !replacingDoc ? (
                <Select
                  value={selectedEmployeeId}
                  onValueChange={setSelectedEmployeeId}
                >
                  <SelectTrigger id="doc-employee" className="min-h-[44px]">
                    <SelectValue placeholder="Select employee" />
                  </SelectTrigger>
                  <SelectContent>
                    {employeeOptions.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.fullName}
                        {emp.employeeCode ? ` (${emp.employeeCode})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="doc-employee"
                  readOnly
                  value={
                    replacingDoc
                      ? replacingDoc.employeeName
                      : session.user.fullName
                  }
                  className="min-h-[44px] bg-secondary"
                />
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="doc-category">Category</Label>
              {replacingDoc ? (
                <Input
                  id="doc-category"
                  readOnly
                  value={CATEGORY_LABELS[replacingDoc.category]}
                  className="min-h-[44px] bg-secondary"
                />
              ) : (
                <Select
                  value={selectedCategory}
                  onValueChange={(val) =>
                    setSelectedCategory(val as DocumentCategory)
                  }
                >
                  <SelectTrigger id="doc-category" className="min-h-[44px]">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="doc-file">File (PDF, JPEG, PNG, WEBP · max 10 MB)</Label>
              <Input
                id="doc-file"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="min-h-[44px] cursor-pointer py-2"
              />
              {fileError ? (
                <p className="text-xs font-medium text-destructive">
                  {fileError}
                </p>
              ) : selectedFile ? (
                <p className="text-xs text-muted-foreground">
                  Selected: {selectedFile.name} ({formatBytes(selectedFile.size)})
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="doc-issued">Issued Date (Optional)</Label>
                <Input
                  id="doc-issued"
                  type="date"
                  value={issuedAtStr}
                  onChange={(e) => setIssuedAtStr(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="doc-expires">Expiry Date (Optional)</Label>
                <Input
                  id="doc-expires"
                  type="date"
                  value={expiresAtStr}
                  onChange={(e) => setExpiresAtStr(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="doc-notes">Notes (Optional)</Label>
              <Input
                id="doc-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document reference number or remarks..."
                maxLength={2000}
                className="min-h-[44px]"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadOpen(false)}
                disabled={isUploading}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isUploading || Boolean(fileError)}
                className="min-h-[44px] gap-2"
              >
                {isUploading ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Uploading...
                  </>
                ) : replacingDoc ? (
                  "Replace Version"
                ) : (
                  "Upload Document"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog
        open={Boolean(previewState)}
        onOpenChange={(open) => {
          if (!open) setPreviewState(null);
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <DialogTitle className="truncate">
                {previewState?.fileName}
              </DialogTitle>
              {previewState && (
                <>
                  <Badge variant="outline">
                    {CATEGORY_LABELS[previewState.category]}
                  </Badge>
                  <Badge variant="secondary">v{previewState.version}</Badge>
                  <ExpiryBadge
                    bucket={previewState.expiryBucket}
                    days={previewState.daysUntilExpiry}
                  />
                </>
              )}
            </div>
            <DialogDescription>
              Short-lived presigned preview link (valid for 120 seconds).
            </DialogDescription>
          </DialogHeader>

          {previewState && (
            <div className="space-y-4">
              <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-md border border-border bg-secondary p-2">
                {previewState.mimeType === "application/pdf" ? (
                  <iframe
                    src={previewState.downloadUrl}
                    title={previewState.fileName}
                    className="h-[65vh] w-full rounded border bg-secondary"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewState.downloadUrl}
                    alt={previewState.fileName}
                    className="max-h-[65vh] w-auto rounded object-contain"
                  />
                )}
              </div>

              <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void openExternalOrBrowser(previewState.downloadUrl)
                  }
                  className="min-h-[44px] gap-2"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open in Browser
                </Button>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      void handleDownload(
                        previewState.id,
                        previewState.fileName,
                      )
                    }
                    className="min-h-[44px] gap-2"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setPreviewState(null)}
                    className="min-h-[44px]"
                  >
                    Close
                  </Button>
                </div>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Delete &ldquo;{deleteTarget?.fileName}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              This will remove the document record from the active vault. This
              action is recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmDelete()}
              disabled={deleteMutation.isPending}
              className="min-h-[44px] gap-2"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting...
                </>
              ) : (
                "Delete Document"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <AppShell title="Employee Document Vault">
      {(session) => <DocumentsWorkspace session={session} />}
    </AppShell>
  );
}
