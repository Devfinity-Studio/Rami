"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRightLeft,
  Briefcase,
  CheckCircle2,
  Loader2,
  MapPin,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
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
import { Checkbox } from "@/components/ui/checkbox";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";
import type { CrmInteractionType } from "@/server/db/schema/crm";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  if (!value.trim()) return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export default function LeadsPipelinePage() {
  return (
    <AppShell title="Leads Pipeline">
      {(session) => <LeadsPipelineContent session={session} />}
    </AppShell>
  );
}

function LeadsPipelineContent({ session }: { session: AppSessionData }) {
  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;
  const canEdit = crmPerm?.canEdit ?? false;
  const isAllScope = crmPerm?.scope === "all";

  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [includeConverted, setIncludeConverted] = useState(false);

  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [stagesOpen, setStagesOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  // New Lead form state
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState("");
  const [estimatedValueMajor, setEstimatedValueMajor] = useState("0");
  const [stageId, setStageId] = useState("");
  const [assignedToId, setAssignedToId] = useState(session.user.id);
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
  const [notes, setNotes] = useState("");

  // Stage config form state
  const [stageCode, setStageCode] = useState("");
  const [stageName, setStageName] = useState("");
  const [stageSortOrder, setStageSortOrder] = useState("10");
  const [stageIsWon, setStageIsWon] = useState(false);
  const [stageIsLost, setStageIsLost] = useState(false);

  // Interaction / GPS Visit form state
  const [interactionType, setInteractionType] =
    useState<CrmInteractionType>("VISIT");
  const [interactionSummary, setInteractionSummary] = useState("");
  const [interactionFollowUp, setInteractionFollowUp] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  } | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  const utils = trpc.useUtils();

  const stagesQuery = trpc.crm.listStages.useQuery(undefined, {
    enabled: canView,
  });

  const leadsQuery = trpc.crm.listLeads.useQuery(
    {
      stageId: stageFilter === "ALL" ? undefined : stageFilter,
      search: search.trim() || undefined,
      includeConverted,
    },
    { enabled: canView },
  );

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const createLeadMutation = trpc.crm.createLead.useMutation({
    onSuccess: () => {
      toast.success("Lead created");
      setNewLeadOpen(false);
      setFullName("");
      setCompanyName("");
      setPhone("");
      setEmail("");
      setSource("");
      setEstimatedValueMajor("0");
      setNextFollowUpAt("");
      setNotes("");
      void utils.crm.listLeads.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateStageMutation = trpc.crm.updateLeadStage.useMutation({
    onSuccess: () => {
      toast.success("Lead stage updated");
      void utils.crm.listLeads.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const convertLeadMutation = trpc.crm.convertLeadToCustomer.useMutation({
    onSuccess: () => {
      toast.success("Lead converted to Customer", {
        description: "Interaction history and deal value preserved.",
      });
      setSelectedLeadId(null);
      void utils.crm.listLeads.invalidate();
      void utils.crm.listCustomers.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const logInteractionMutation = trpc.crm.logInteraction.useMutation({
    onSuccess: () => {
      toast.success("Interaction logged");
      setInteractionSummary("");
      setInteractionFollowUp("");
      setGpsCoords(null);
      void utils.crm.listLeads.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const upsertStageMutation = trpc.crm.upsertStage.useMutation({
    onSuccess: () => {
      toast.success("Pipeline stage saved");
      setStageCode("");
      setStageName("");
      setStageSortOrder("10");
      setStageIsWon(false);
      setStageIsLost(false);
      void utils.crm.listStages.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const stages = useMemo(() => stagesQuery.data ?? [], [stagesQuery.data]);
  const leads = useMemo(() => leadsQuery.data ?? [], [leadsQuery.data]);
  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId],
  );

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view the CRM Leads Pipeline.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleCaptureGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(
        "Unable to capture GPS coordinates. You can still save the interaction without location.",
      );
      return;
    }

    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : undefined,
        });
        setInteractionType("VISIT");
        setCapturingGps(false);
        toast.success("GPS coordinates captured");
      },
      () => {
        setCapturingGps(false);
        toast.error(
          "Unable to capture GPS coordinates. You can still save the interaction without location.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    const minor = parseMajorToMinor(estimatedValueMajor);
    if (minor === null) {
      toast.error("Please enter a valid non-negative estimated value.");
      return;
    }
    const resolvedStageId = stageId || stages[0]?.id;
    if (!resolvedStageId) {
      toast.error("No pipeline stage available.");
      return;
    }

    createLeadMutation.mutate({
      fullName,
      companyName: companyName || undefined,
      phone: phone || undefined,
      email: email || undefined,
      source: source || undefined,
      estimatedValueMinor: minor,
      stageId: resolvedStageId,
      assignedToId: isAllScope ? assignedToId : session.user.id,
      nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt) : undefined,
      notes: notes || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Leads Pipeline
          </h2>
          <p className="text-sm text-muted-foreground">
            Track prospects through stages, log GPS visits, and convert to
            customers in one click.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/crm/customers">Customer Directory</Link>
          </Button>
          {canEdit && isAllScope && (
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setStagesOpen(true)}
            >
              <Settings2 className="mr-2 h-4 w-4" />
              Configure Stages
            </Button>
          )}
          {canCreate && (
            <Button
              className="min-h-[44px]"
              onClick={() => {
                if (!stageId && stages[0]?.id) setStageId(stages[0].id);
                setNewLeadOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              New Lead
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search leads by name, company, phone, or email..."
                className="min-h-[44px] pl-9"
              />
            </div>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={includeConverted}
                onCheckedChange={(v) => setIncludeConverted(v === true)}
              />
              Show converted leads
            </label>
          </div>

          <Tabs value={stageFilter} onValueChange={setStageFilter}>
            <TabsList className="flex h-auto flex-wrap justify-start gap-1">
              <TabsTrigger value="ALL" className="min-h-[44px]">
                All Stages
              </TabsTrigger>
              {stages.map((s) => (
                <TabsTrigger key={s.id} value={s.id} className="min-h-[44px]">
                  {s.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardContent>
      </Card>

      {leadsQuery.isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading leads...
        </div>
      ) : leads.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Briefcase className="h-5 w-5 text-muted-foreground" />
              No leads in pipeline
            </CardTitle>
            <CardDescription>
              Create a new lead or adjust your stage and search filters to see
              results.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {leads.map((lead) => (
            <Card key={lead.id} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{lead.fullName}</CardTitle>
                    {lead.companyName && (
                      <CardDescription>{lead.companyName}</CardDescription>
                    )}
                  </div>
                  <Badge
                    variant={
                      lead.isWonStage
                        ? "default"
                        : lead.isLostStage
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {lead.stageName}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Est. Value</span>
                  <span className="font-semibold">
                    {formatCurrencyMinor(lead.estimatedValueMinor)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Owner</span>
                  <span>{lead.assignedToName ?? "Unassigned"}</span>
                </div>
                {(lead.phone || lead.email) && (
                  <div className="truncate text-xs text-muted-foreground">
                    {lead.phone ?? lead.email}
                  </div>
                )}
                {lead.convertedCustomerId && (
                  <Badge variant="outline" className="gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Converted to Customer
                  </Badge>
                )}
                <Button
                  variant="outline"
                  className="min-h-[44px] w-full"
                  onClick={() => setSelectedLeadId(lead.id)}
                >
                  View / Actions
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* New Lead Dialog */}
      <Dialog open={newLeadOpen} onOpenChange={setNewLeadOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New Lead</DialogTitle>
            <DialogDescription>
              Add a prospect to the CRM pipeline.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLead} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="lead-name">Full Name *</Label>
              <Input
                id="lead-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lead-company">Company</Label>
                <Input
                  id="lead-company"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lead-source">Source</Label>
                <Input
                  id="lead-source"
                  placeholder="Referral, Walk-in, Web..."
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lead-phone">Phone</Label>
                <Input
                  id="lead-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lead-email">Email</Label>
                <Input
                  id="lead-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lead-value">Estimated Value</Label>
                <Input
                  id="lead-value"
                  type="number"
                  min="0"
                  step="0.01"
                  value={estimatedValueMajor}
                  onChange={(e) => setEstimatedValueMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Stage</Label>
                <Select
                  value={stageId || stages[0]?.id || ""}
                  onValueChange={setStageId}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue placeholder="Select stage" />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {isAllScope && employeesQuery.data && (
              <div className="space-y-1.5">
                <Label>Assigned Employee</Label>
                <Select value={assignedToId} onValueChange={setAssignedToId}>
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue placeholder="Assign owner" />
                  </SelectTrigger>
                  <SelectContent>
                    {employeesQuery.data.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="lead-followup">Next Follow-Up</Label>
              <Input
                id="lead-followup"
                type="datetime-local"
                value={nextFollowUpAt}
                onChange={(e) => setNextFollowUpAt(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-notes">Notes</Label>
              <Textarea
                id="lead-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={createLeadMutation.isPending}
              >
                {createLeadMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Create Lead
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Lead Detail & Visit Sheet */}
      <Sheet
        open={Boolean(selectedLead)}
        onOpenChange={(open) => !open && setSelectedLeadId(null)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selectedLead && (
            <>
              <SheetHeader>
                <SheetTitle>{selectedLead.fullName}</SheetTitle>
                <SheetDescription>
                  {selectedLead.companyName ?? "Individual Prospect"} ·{" "}
                  {formatCurrencyMinor(selectedLead.estimatedValueMinor)}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-6 space-y-6">
                {canEdit && (
                  <div className="space-y-2">
                    <Label>Pipeline Stage</Label>
                    <Select
                      value={selectedLead.stageId}
                      onValueChange={(nextStageId) =>
                        updateStageMutation.mutate({
                          leadId: selectedLead.id,
                          stageId: nextStageId,
                        })
                      }
                    >
                      <SelectTrigger className="min-h-[44px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {stages.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {canEdit && (
                  <Button
                    className="min-h-[44px] w-full"
                    disabled={
                      Boolean(selectedLead.convertedCustomerId) ||
                      convertLeadMutation.isPending
                    }
                    onClick={() =>
                      convertLeadMutation.mutate({
                        leadId: selectedLead.id,
                        createInitialDeal: true,
                      })
                    }
                  >
                    {convertLeadMutation.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRightLeft className="mr-2 h-4 w-4" />
                    )}
                    {selectedLead.convertedCustomerId
                      ? "Already Converted"
                      : "Convert to Customer"}
                  </Button>
                )}

                {canCreate && (
                  <div className="space-y-3 rounded-lg border p-4">
                    <h3 className="font-semibold">
                      Log Interaction / GPS Visit
                    </h3>
                    <div className="space-y-1.5">
                      <Label>Type</Label>
                      <Select
                        value={interactionType}
                        onValueChange={(v) =>
                          setInteractionType(v as CrmInteractionType)
                        }
                      >
                        <SelectTrigger className="min-h-[44px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="VISIT">Field Visit</SelectItem>
                          <SelectItem value="CALL">Phone Call</SelectItem>
                          <SelectItem value="MEETING">Meeting</SelectItem>
                          <SelectItem value="EMAIL">Email</SelectItem>
                          <SelectItem value="NOTE">Note</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="interaction-summary">Summary *</Label>
                      <Textarea
                        id="interaction-summary"
                        placeholder="Outcome of call or site visit..."
                        value={interactionSummary}
                        onChange={(e) => setInteractionSummary(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="interaction-followup">
                        Next Follow-Up
                      </Label>
                      <Input
                        id="interaction-followup"
                        type="datetime-local"
                        value={interactionFollowUp}
                        onChange={(e) => setInteractionFollowUp(e.target.value)}
                        className="min-h-[44px]"
                      />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px] flex-1"
                        onClick={handleCaptureGps}
                        disabled={capturingGps}
                      >
                        {capturingGps ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <MapPin className="mr-2 h-4 w-4" />
                        )}
                        Capture GPS Visit
                      </Button>
                      <Button
                        type="button"
                        className="min-h-[44px] flex-1"
                        disabled={
                          !interactionSummary.trim() ||
                          logInteractionMutation.isPending
                        }
                        onClick={() =>
                          logInteractionMutation.mutate({
                            leadId: selectedLead.id,
                            type: interactionType,
                            summary: interactionSummary.trim(),
                            nextFollowUpAt: interactionFollowUp
                              ? new Date(interactionFollowUp)
                              : undefined,
                            latitude: gpsCoords?.latitude,
                            longitude: gpsCoords?.longitude,
                            accuracyMeters: gpsCoords?.accuracyMeters,
                          })
                        }
                      >
                        Log Interaction
                      </Button>
                    </div>
                    {gpsCoords && (
                      <p className="text-xs text-emerald-700">
                        GPS stamped: {gpsCoords.latitude.toFixed(5)},{" "}
                        {gpsCoords.longitude.toFixed(5)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Configure Pipeline Stages Dialog */}
      <Dialog open={stagesOpen} onOpenChange={setStagesOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Configure Pipeline Stages</DialogTitle>
            <DialogDescription>
              Add or update CRM pipeline stages.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              {stages.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-medium">{s.name}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      ({s.code})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.isWonStage && <Badge>Won</Badge>}
                    {s.isLostStage && <Badge variant="destructive">Lost</Badge>}
                    <Badge variant="outline">#{s.sortOrder}</Badge>
                  </div>
                </div>
              ))}
            </div>
            <form
              className="space-y-3 border-t pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                upsertStageMutation.mutate({
                  code: stageCode.trim().toUpperCase(),
                  name: stageName.trim(),
                  sortOrder: Number(stageSortOrder) || 0,
                  isWonStage: stageIsWon,
                  isLostStage: stageIsLost,
                });
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="stage-code">Stage Code *</Label>
                  <Input
                    id="stage-code"
                    required
                    placeholder="NEGOTIATION"
                    value={stageCode}
                    onChange={(e) => setStageCode(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="stage-name">Display Name *</Label>
                  <Input
                    id="stage-name"
                    required
                    placeholder="Negotiation"
                    value={stageName}
                    onChange={(e) => setStageName(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="w-28 space-y-1.5">
                  <Label htmlFor="stage-order">Order</Label>
                  <Input
                    id="stage-order"
                    type="number"
                    value={stageSortOrder}
                    onChange={(e) => setStageSortOrder(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <label className="flex min-h-[44px] items-center gap-2 text-sm">
                  <Checkbox
                    checked={stageIsWon}
                    onCheckedChange={(v) => setStageIsWon(v === true)}
                  />
                  Won Stage
                </label>
                <label className="flex min-h-[44px] items-center gap-2 text-sm">
                  <Checkbox
                    checked={stageIsLost}
                    onCheckedChange={(v) => setStageIsLost(v === true)}
                  />
                  Lost Stage
                </label>
              </div>
              <Button
                type="submit"
                className="min-h-[44px] w-full"
                disabled={upsertStageMutation.isPending}
              >
                Save Stage
              </Button>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
