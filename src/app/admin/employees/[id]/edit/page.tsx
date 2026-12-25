"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Save,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";
import type { DocumentCategory } from "@/server/db/schema/documents";

const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
type BloodGroup = (typeof BLOOD_GROUPS)[number];

const WORK_LOCATIONS = [
  { value: "ON_SITE", label: "On-Site" },
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
] as const;
type WorkLocationType = (typeof WORK_LOCATIONS)[number]["value"];

interface DocumentSlot {
  category: DocumentCategory;
  label: string;
  description: string;
}

const ONBOARDING_DOCUMENT_SLOTS: DocumentSlot[] = [
  {
    category: "AADHAR_CARD",
    label: "Aadhar Card",
    description: "Government identity proof (PDF only)",
  },
  {
    category: "PAN_CARD",
    label: "PAN Card",
    description: "Permanent Account Number card (PDF only)",
  },
  {
    category: "TENTH_MARKSHEET",
    label: "10th Marksheet",
    description: "Secondary school certificate/marksheet (PDF only)",
  },
  {
    category: "TWELFTH_MARKSHEET",
    label: "12th Marksheet",
    description: "Higher secondary marksheet (PDF only)",
  },
  {
    category: "HEALTH_REPORT",
    label: "Health Reports",
    description: "Medical fitness / health checkup report (PDF only)",
  },
  {
    category: "OTHER",
    label: "Other Document",
    description: "Any additional onboarding document (PDF only)",
  },
];

function resizeProfilePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const maxDim = 400;
        const scale =
          Math.max(img.width, img.height) > maxDim
            ? maxDim / Math.max(img.width, img.height)
            : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function EditEmployeeForm({ session }: { session: AppSessionData }) {
  const params = useParams<{ id: string }>();
  const employeeId = params.id;
  const router = useRouter();

  const canEdit = session.permissions.admin_rbac?.canEdit === true;
  const canView = session.permissions.admin_rbac?.canView === true;
  const canViewDocs = session.permissions.documents?.canView === true;

  const [initialized, setInitialized] = useState(false);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [supervisorId, setSupervisorId] = useState<string>("NONE");
  const [phone, setPhone] = useState("");
  const [bloodGroup, setBloodGroup] = useState<string>("NONE");
  const [workLocationType, setWorkLocationType] =
    useState<WorkLocationType>("ON_SITE");
  const [address, setAddress] = useState("");
  const [pendingDocFiles, setPendingDocFiles] = useState<
    Partial<Record<DocumentCategory, File>>
  >({});
  const [isSaving, setIsSaving] = useState(false);

  const pfpInputRef = useRef<HTMLInputElement | null>(null);

  const employeeQuery = trpc.employees.getById.useQuery(
    { id: employeeId },
    { enabled: canView && Boolean(employeeId) },
  );
  const rolesQuery = trpc.roles.list.useQuery(undefined, { enabled: canView });
  const supervisorsQuery = trpc.employees.listSupervisors.useQuery(undefined, {
    enabled: canView,
  });
  const docsQuery = trpc.documents.list.useQuery(
    { employeeId },
    { enabled: canViewDocs && Boolean(employeeId) },
  );

  const rolesList = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const supervisorsList = useMemo(
    () =>
      (supervisorsQuery.data ?? []).filter((sup) => sup.id !== employeeId),
    [supervisorsQuery.data, employeeId],
  );

  const existingDocByCategory = useMemo(() => {
    const map = new Map<
      DocumentCategory,
      { id: string; fileName: string; fileSizeBytes: number; version: number }
    >();
    for (const doc of docsQuery.data ?? []) {
      if (!map.has(doc.category)) {
        map.set(doc.category, {
          id: doc.id,
          fileName: doc.fileName,
          fileSizeBytes: doc.fileSizeBytes,
          version: doc.version,
        });
      }
    }
    return map;
  }, [docsQuery.data]);

  useEffect(() => {
    const emp = employeeQuery.data;
    if (!emp || initialized) return;

    const fallbackParts = emp.fullName.trim().split(/\s+/);
    setFirstName(emp.firstName ?? fallbackParts[0] ?? "");
    setLastName(emp.lastName ?? fallbackParts.slice(1).join(" "));
    setEmail(emp.email);
    setEmployeeCode(emp.employeeCode ?? "");
    setProfilePhotoUrl(emp.profilePhotoUrl ?? null);
    setPhone(emp.phone ?? "");
    setAddress(emp.address ?? "");
    setBloodGroup(emp.bloodGroup ?? "NONE");
    setWorkLocationType(
      (emp.workLocationType as WorkLocationType | null) ?? "ON_SITE",
    );
    setRoleId(emp.roleId);
    setSupervisorId(emp.supervisorId ?? "NONE");
    setInitialized(true);
  }, [employeeQuery.data, initialized]);

  const updateEmployeeMutation = trpc.employees.update.useMutation();
  const getUploadUrlMutation = trpc.documents.getUploadUrl.useMutation();
  const confirmUploadMutation = trpc.documents.confirmUpload.useMutation();
  const replaceDocumentMutation = trpc.documents.replaceDocument.useMutation();
  const utils = trpc.useUtils();

  async function handlePfpChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file for the profile photo.");
      return;
    }
    try {
      const resized = await resizeProfilePhoto(file);
      try {
        const blobRes = await fetch(resized);
        const blob = await blobRes.blob();
        const formData = new FormData();
        formData.append(
          "file",
          new File([blob], "avatar.jpg", { type: "image/jpeg" }),
        );
        const uploadRes = await fetch("/api/objects/pfps", {
          method: "POST",
          body: formData,
        });
        if (uploadRes.ok) {
          const data = (await uploadRes.json()) as { url: string };
          setProfilePhotoUrl(data.url);
          toast.success("Profile photo uploaded to Neon Object Storage.");
          return;
        }
      } catch {
        // Fallback to resized data URL if object upload endpoint is unavailable
      }
      setProfilePhotoUrl(resized);
    } catch {
      toast.error("Could not process the selected profile photo.");
    }
  }

  function handlePdfSelected(
    category: DocumentCategory,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isPdfMime = file.type === "application/pdf";
    const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
    if (!isPdfMime && !isPdfExt) {
      toast.error(`"${file.name}" is not a PDF. Only PDF files are allowed.`);
      return;
    }
    if (file.size <= 0 || file.size > MAX_DOCUMENT_SIZE_BYTES) {
      toast.error(`"${file.name}" exceeds the 10 MB limit.`);
      return;
    }

    setPendingDocFiles((prev) => ({ ...prev, [category]: file }));
  }

  function removePendingPdf(category: DocumentCategory) {
    setPendingDocFiles((prev) => {
      const next = { ...prev };
      delete next[category];
      return next;
    });
  }

  async function handleViewExistingDoc(documentId: string) {
    try {
      const res = await utils.documents.getDownloadUrl.fetch({
        id: documentId,
      });
      window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to open document.",
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!firstName.trim()) {
      toast.error("First name is required.");
      return;
    }
    if (!roleId) {
      toast.error("Please select a role.");
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateEmployeeMutation.mutateAsync({
        id: employeeId,
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        email: email.trim(),
        employeeCode: employeeCode.trim() || null,
        roleId,
        supervisorId: supervisorId === "NONE" ? null : supervisorId,
        profilePhotoUrl,
        phone: phone.trim() || null,
        address: address.trim() || null,
        bloodGroup: bloodGroup === "NONE" ? null : (bloodGroup as BloodGroup),
        workLocationType,
      });

      const pendingDocs = Object.entries(pendingDocFiles) as Array<
        [DocumentCategory, File]
      >;

      for (const [category, file] of pendingDocs) {
        const { uploadUrl, storageKey } =
          await getUploadUrlMutation.mutateAsync({
            employeeId,
            fileName: file.name,
            mimeType: "application/pdf",
            fileSizeBytes: file.size,
          });

        const putRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: file,
        });

        if (!putRes.ok) {
          throw new Error(`Failed to upload ${file.name}.`);
        }

        const existingDoc = existingDocByCategory.get(category);
        if (existingDoc) {
          await replaceDocumentMutation.mutateAsync({
            documentId: existingDoc.id,
            fileName: file.name,
            storageKey,
            mimeType: "application/pdf",
            fileSizeBytes: file.size,
            notes: "Updated from employee edit page",
          });
        } else {
          await confirmUploadMutation.mutateAsync({
            employeeId,
            category,
            fileName: file.name,
            storageKey,
            mimeType: "application/pdf",
            fileSizeBytes: file.size,
            notes: "Uploaded from employee edit page",
          });
        }
      }

      await Promise.all([
        utils.employees.list.invalidate(),
        utils.employees.getById.invalidate({ id: employeeId }),
        utils.documents.list.invalidate({ employeeId }),
      ]);

      toast.success(`Updated employee "${updated.fullName}".`);
      router.push("/admin/employees");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update employee.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (!canEdit) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to edit employees.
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
              "Could not load this employee account."}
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

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-5xl space-y-6 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Button
            type="button"
            variant="ghost"
            asChild
            className="-ml-2 h-9 px-2 text-muted-foreground"
          >
            <Link href="/admin/employees">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Employees
            </Link>
          </Button>
          <h1 className="text-2xl font-bold tracking-tight">
            Edit Employee: {employeeQuery.data.fullName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Update profile picture, personal details, supervisor assignment,
            work location, and linked PDF documents.
          </p>
        </div>
      </div>

      {/* Section 1: Profile Photo & Basic Identity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Profile Photo &amp; Account Identity
          </CardTitle>
          <CardDescription>
            Update the employee&apos;s photo, name, email, code, and role.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed bg-muted">
              {profilePhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profilePhotoUrl}
                  alt="Employee profile preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Camera className="h-7 w-7 text-muted-foreground" />
              )}
            </div>
            <input
              ref={pfpInputRef}
              type="file"
              accept="image/*"
              onChange={handlePfpChange}
              className="hidden"
            />
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => pfpInputRef.current?.click()}
                  className="min-h-[44px] gap-2"
                >
                  <Upload className="h-4 w-4" />
                  {profilePhotoUrl ? "Change Photo" : "Upload PFP"}
                </Button>
                {profilePhotoUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setProfilePhotoUrl(null)}
                    className="min-h-[44px] text-destructive"
                  >
                    <Trash2 className="mr-1.5 h-4 w-4" />
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Optional square photo (JPEG, PNG, or WEBP).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-first-name" className="text-xs font-semibold">
                First Name *
              </Label>
              <Input
                id="edit-first-name"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-last-name" className="text-xs font-semibold">
                Last Name
              </Label>
              <Input
                id="edit-last-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email" className="text-xs font-semibold">
                Work Email *
              </Label>
              <Input
                id="edit-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-code" className="text-xs font-semibold">
                Employee Code
              </Label>
              <Input
                id="edit-code"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="edit-role" className="text-xs font-semibold">
                Role *
              </Label>
              <Select value={roleId} onValueChange={setRoleId}>
                <SelectTrigger id="edit-role" className="min-h-[44px]">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  {rolesList.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Supervisor, Contact, Health & Work Location */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Supervisor, Contact &amp; Work Details
          </CardTitle>
          <CardDescription>
            Assign a registered supervisor, phone number, blood group, work
            location mode, and residential address.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="edit-supervisor" className="text-xs font-semibold">
              Supervisor (if any)
            </Label>
            <Select value={supervisorId} onValueChange={setSupervisorId}>
              <SelectTrigger id="edit-supervisor" className="min-h-[44px]">
                <SelectValue placeholder="Select a registered supervisor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">No supervisor</SelectItem>
                {supervisorsList.map((sup) => (
                  <SelectItem key={sup.id} value={sup.id}>
                    {sup.fullName}
                    {sup.employeeCode ? ` (${sup.employeeCode})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-phone" className="text-xs font-semibold">
              Phone Number
            </Label>
            <Input
              id="edit-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="min-h-[44px]"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-blood-group" className="text-xs font-semibold">
              Blood Group
            </Label>
            <Select value={bloodGroup} onValueChange={setBloodGroup}>
              <SelectTrigger id="edit-blood-group" className="min-h-[44px]">
                <SelectValue placeholder="Select blood group" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">Not specified</SelectItem>
                {BLOOD_GROUPS.map((bg) => (
                  <SelectItem key={bg} value={bg}>
                    {bg}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-location" className="text-xs font-semibold">
              Work Location
            </Label>
            <Select
              value={workLocationType}
              onValueChange={(v) => setWorkLocationType(v as WorkLocationType)}
            >
              <SelectTrigger id="edit-location" className="min-h-[44px]">
                <SelectValue placeholder="Select work location" />
              </SelectTrigger>
              <SelectContent>
                {WORK_LOCATIONS.map((loc) => (
                  <SelectItem key={loc.value} value={loc.value}>
                    {loc.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="edit-address" className="text-xs font-semibold">
              Residential Address
            </Label>
            <Textarea
              id="edit-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House/Flat No., Street, City, State, PIN Code"
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Linked Onboarding Documents (PDF Only) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Employee Documents (PDF Only)
              </CardTitle>
              <CardDescription>
                View existing linked PDFs or upload/replace documents (max 10 MB
                each, <code>.pdf</code> only).
              </CardDescription>
            </div>
            <Badge variant="outline">PDF Only</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ONBOARDING_DOCUMENT_SLOTS.map((slot) => {
            const existing = existingDocByCategory.get(slot.category);
            const pending = pendingDocFiles[slot.category];
            const inputId = `edit-doc-${slot.category}`;

            return (
              <div
                key={slot.category}
                className="flex flex-col justify-between gap-3 rounded-lg border p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={inputId} className="text-sm font-semibold">
                      {slot.label}
                    </Label>
                    {pending ? (
                      <Badge variant="secondary">New PDF Queued</Badge>
                    ) : existing ? (
                      <Badge variant="default" className="gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        v{existing.version}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {slot.description}
                  </p>
                </div>

                {pending ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <span className="truncate font-medium">
                        {pending.name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        ({formatBytes(pending.size)})
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removePendingPdf(slot.category)}
                      className="h-8 px-2 text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {existing && (
                      <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-primary" />
                          <span className="truncate font-medium">
                            {existing.fileName}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            ({formatBytes(existing.fileSizeBytes)})
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleViewExistingDoc(existing.id)}
                          className="h-8 gap-1 px-2"
                        >
                          <Download className="h-3.5 w-3.5" />
                          View
                        </Button>
                      </div>
                    )}
                    <input
                      id={inputId}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => handlePdfSelected(slot.category, e)}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        document.getElementById(inputId)?.click()
                      }
                      className="min-h-[44px] w-full gap-2"
                    >
                      <Upload className="h-4 w-4" />
                      {existing ? "Replace PDF" : "Select PDF"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Form Actions */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          asChild
          className="min-h-[44px]"
        >
          <Link href="/admin/employees">Cancel</Link>
        </Button>
        <Button
          type="submit"
          disabled={isSaving}
          className="min-h-[44px] gap-2"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isSaving ? "Saving Changes..." : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}

export default function EditEmployeePage() {
  return (
    <AppShell title="Edit Employee">
      {(session) => <EditEmployeeForm session={session} />}
    </AppShell>
  );
}
