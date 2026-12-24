"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Car,
  Fuel,
  Gauge,
  Loader2,
  Plus,
  RotateCcw,
  ShieldAlert,
  UserCheck,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";
import type {
  VehicleFuelType,
  VehicleStatus,
} from "@/server/db/schema/fleet";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export default function FleetPage() {
  return (
    <AppShell title="Fleet, Mileage & Fuel">
      {(session) => <FleetContent session={session} />}
    </AppShell>
  );
}

function FleetContent({ session }: { session: AppSessionData }) {
  const fleetPerm = session.permissions.fleet;
  const canView = fleetPerm?.canView ?? false;
  const canCreate = fleetPerm?.canCreate ?? false;
  const canEdit = fleetPerm?.canEdit ?? false;
  const isAllScope = fleetPerm?.scope === "all";

  // Dialog open states
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [odometerOpen, setOdometerOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<{
    id: string;
    plateNumber: string;
    startOdometerKm: number;
  } | null>(null);
  const [returnOdoKm, setReturnOdoKm] = useState("");

  // Vehicle form state
  const [editingVehicleId, setEditingVehicleId] = useState<string | undefined>(
    undefined,
  );
  const [plateNumber, setPlateNumber] = useState("");
  const [model, setModel] = useState("");
  const [fuelType, setFuelType] = useState<VehicleFuelType>("PETROL");
  const [tankCapacity, setTankCapacity] = useState("55");
  const [currentOdo, setCurrentOdo] = useState("0");
  const [vehicleStatus, setVehicleStatus] = useState<VehicleStatus>("ACTIVE");
  const [vehicleNotes, setVehicleNotes] = useState("");

  // Assignment form state
  const [assignVehicleId, setAssignVehicleId] = useState("");
  const [assignEmployeeId, setAssignEmployeeId] = useState(session.user.id);
  const [assignStartKm, setAssignStartKm] = useState("");
  const [assignNotes, setAssignNotes] = useState("");

  // Odometer form state
  const [odoVehicleId, setOdoVehicleId] = useState("");
  const [odoStartKm, setOdoStartKm] = useState("");
  const [odoEndKm, setOdoEndKm] = useState("");
  const [odoPurpose, setOdoPurpose] = useState("");

  // Fuel form state
  const [fuelVehicleId, setFuelVehicleId] = useState("");
  const [fuelOdoKm, setFuelOdoKm] = useState("");
  const [fuelLiters, setFuelLiters] = useState("");
  const [fuelCostMajor, setFuelCostMajor] = useState("");
  const [fuelIsFull, setFuelIsFull] = useState(true);
  const [fuelReceiptKey, setFuelReceiptKey] = useState("");

  const utils = trpc.useUtils();

  const vehiclesQuery = trpc.fleet.listVehicles.useQuery(undefined, {
    enabled: canView,
  });
  const assignmentsQuery = trpc.fleet.listAssignments.useQuery(undefined, {
    enabled: canView,
  });
  const odometerQuery = trpc.fleet.listOdometerLogs.useQuery(undefined, {
    enabled: canView,
  });
  const fuelQuery = trpc.fleet.listFuelLogs.useQuery(undefined, {
    enabled: canView,
  });
  const summaryQuery = trpc.fleet.getFleetSummary.useQuery(undefined, {
    enabled: canView,
  });
  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const invalidateFleet = () => {
    void utils.fleet.listVehicles.invalidate();
    void utils.fleet.listAssignments.invalidate();
    void utils.fleet.listOdometerLogs.invalidate();
    void utils.fleet.listFuelLogs.invalidate();
    void utils.fleet.getFleetSummary.invalidate();
  };

  const upsertVehicleMutation = trpc.fleet.upsertVehicle.useMutation({
    onSuccess: () => {
      toast.success("Vehicle saved");
      setVehicleOpen(false);
      setEditingVehicleId(undefined);
      invalidateFleet();
    },
    onError: (err) => toast.error(err.message),
  });

  const assignVehicleMutation = trpc.fleet.assignVehicle.useMutation({
    onSuccess: () => {
      toast.success("Vehicle assigned");
      setAssignOpen(false);
      invalidateFleet();
    },
    onError: (err) => toast.error(err.message),
  });

  const returnVehicleMutation = trpc.fleet.returnVehicle.useMutation({
    onSuccess: () => {
      toast.success("Vehicle returned");
      setReturnTarget(null);
      setReturnOdoKm("");
      invalidateFleet();
    },
    onError: (err) => toast.error(err.message),
  });

  const logOdometerMutation = trpc.fleet.logOdometer.useMutation({
    onSuccess: (data) => {
      toast.success(
        data.hasGap
          ? `Odometer logged (gap of ${data.gapKm} km flagged)`
          : "Odometer logged",
      );
      setOdometerOpen(false);
      setOdoStartKm("");
      setOdoEndKm("");
      setOdoPurpose("");
      invalidateFleet();
    },
    onError: (err) => toast.error(err.message),
  });

  const logFuelMutation = trpc.fleet.logFuelFillUp.useMutation({
    onSuccess: () => {
      toast.success("Fuel fill-up logged");
      setFuelOpen(false);
      setFuelOdoKm("");
      setFuelLiters("");
      setFuelCostMajor("");
      setFuelReceiptKey("");
      invalidateFleet();
    },
    onError: (err) => toast.error(err.message),
  });

  const vehicleList = useMemo(
    () => vehiclesQuery.data ?? [],
    [vehiclesQuery.data],
  );
  const summary = summaryQuery.data;

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Fleet & Fuel records.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Fleet, Mileage & Fuel
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage vehicles, assignments, monotonic odometer logs, and full-tank
            fuel efficiency.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && (
            <>
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={() => {
                  if (!odoVehicleId && vehicleList[0]?.id) {
                    setOdoVehicleId(vehicleList[0].id);
                    setOdoStartKm(String(vehicleList[0].currentOdometerKm));
                  }
                  setOdometerOpen(true);
                }}
              >
                <Gauge className="mr-2 h-4 w-4" />
                Log Odometer
              </Button>
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={() => {
                  if (!fuelVehicleId && vehicleList[0]?.id) {
                    setFuelVehicleId(vehicleList[0].id);
                    setFuelOdoKm(String(vehicleList[0].currentOdometerKm));
                  }
                  setFuelOpen(true);
                }}
              >
                <Fuel className="mr-2 h-4 w-4" />
                Log Fuel
              </Button>
            </>
          )}
          {canEdit && isAllScope && (
            <Button
              className="min-h-[44px]"
              onClick={() => {
                setEditingVehicleId(undefined);
                setPlateNumber("");
                setModel("");
                setFuelType("PETROL");
                setTankCapacity("55");
                setCurrentOdo("0");
                setVehicleStatus("ACTIVE");
                setVehicleNotes("");
                setVehicleOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add Vehicle
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Vehicles / Active</CardDescription>
            <CardTitle className="text-2xl">
              {summary?.totalVehicles ?? 0} / {summary?.activeAssignments ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Logged Distance</CardDescription>
            <CardTitle className="text-2xl">
              {(summary?.totalDistanceKm ?? 0).toLocaleString()} km
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Fleet Fuel Spend</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(summary?.totalFuelCostMinor ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Efficiency / Cost per km</CardDescription>
            <CardTitle className="text-2xl">
              {summary?.avgKmPerLiter !== null &&
              summary?.avgKmPerLiter !== undefined
                ? `${summary.avgKmPerLiter} km/L`
                : "—"}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {summary?.avgCostPerKmMinor !== null &&
                summary?.avgCostPerKmMinor !== undefined
                  ? `(${formatCurrencyMinor(summary.avgCostPerKmMinor)}/km)`
                  : ""}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Tabs defaultValue="vehicles">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          <TabsTrigger value="vehicles" className="min-h-[44px]">
            Vehicles
          </TabsTrigger>
          <TabsTrigger value="assignments" className="min-h-[44px]">
            Assignments
          </TabsTrigger>
          <TabsTrigger value="odometer" className="min-h-[44px]">
            Odometer Logs
          </TabsTrigger>
          <TabsTrigger value="fuel" className="min-h-[44px]">
            Fuel & Efficiency
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vehicles" className="mt-4">
          {vehiclesQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading vehicles...
            </div>
          ) : vehicleList.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Car className="h-5 w-5 text-muted-foreground" />
                  No vehicles registered
                </CardTitle>
                <CardDescription>
                  Add a vehicle to start tracking assignments, mileage, and fuel
                  costs.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Plate</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead>Fuel / Tank</TableHead>
                    <TableHead>Odometer</TableHead>
                    <TableHead>Assignee</TableHead>
                    <TableHead>Status</TableHead>
                    {canEdit && isAllScope && (
                      <TableHead className="text-right">Action</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vehicleList.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-semibold">
                        {v.plateNumber}
                      </TableCell>
                      <TableCell>{v.model}</TableCell>
                      <TableCell>
                        {v.fuelType} · {v.tankCapacityLiters} L
                      </TableCell>
                      <TableCell>
                        {v.currentOdometerKm.toLocaleString()} km
                      </TableCell>
                      <TableCell>
                        {v.activeAssignment?.employeeName ?? "Unassigned"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            v.status === "ACTIVE"
                              ? "default"
                              : v.status === "MAINTENANCE"
                                ? "secondary"
                                : "destructive"
                          }
                        >
                          {v.status}
                        </Badge>
                      </TableCell>
                      {canEdit && isAllScope && (
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-[44px]"
                            onClick={() => {
                              setEditingVehicleId(v.id);
                              setPlateNumber(v.plateNumber);
                              setModel(v.model);
                              setFuelType(v.fuelType);
                              setTankCapacity(String(v.tankCapacityLiters));
                              setCurrentOdo(String(v.currentOdometerKm));
                              setVehicleStatus(v.status);
                              setVehicleNotes(v.notes ?? "");
                              setVehicleOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="assignments" className="mt-4 space-y-4">
          {canCreate && isAllScope && (
            <div className="flex justify-end">
              <Button
                className="min-h-[44px]"
                onClick={() => {
                  if (!assignVehicleId && vehicleList[0]?.id) {
                    setAssignVehicleId(vehicleList[0].id);
                    setAssignStartKm(String(vehicleList[0].currentOdometerKm));
                  }
                  setAssignOpen(true);
                }}
              >
                <UserCheck className="mr-2 h-4 w-4" />
                Assign Vehicle
              </Button>
            </div>
          )}
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Assigned</TableHead>
                  <TableHead>Start / End km</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && isAllScope && (
                    <TableHead className="text-right">Action</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(assignmentsQuery.data ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">
                      {a.plateNumber} ({a.vehicleModel})
                    </TableCell>
                    <TableCell>{a.employeeName}</TableCell>
                    <TableCell>
                      {new Date(a.assignedAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      {a.startOdometerKm.toLocaleString()}
                      {a.endOdometerKm !== null
                        ? ` → ${a.endOdometerKm.toLocaleString()} km`
                        : " km"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={a.returnedAt ? "outline" : "default"}>
                        {a.returnedAt ? "Returned" : "Active"}
                      </Badge>
                    </TableCell>
                    {canEdit && isAllScope && (
                      <TableCell className="text-right">
                        {!a.returnedAt && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-[44px]"
                            onClick={() => {
                              setReturnTarget({
                                id: a.id,
                                plateNumber: a.plateNumber,
                                startOdometerKm: a.startOdometerKm,
                              });
                              setReturnOdoKm(String(a.startOdometerKm));
                            }}
                          >
                            <RotateCcw className="mr-2 h-4 w-4" />
                            Return
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="odometer" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Start → End</TableHead>
                  <TableHead>Distance</TableHead>
                  <TableHead>Purpose</TableHead>
                  <TableHead>Validation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(odometerQuery.data ?? []).map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-medium">
                      {log.plateNumber}
                    </TableCell>
                    <TableCell>{log.employeeName}</TableCell>
                    <TableCell>
                      {log.startOdometerKm.toLocaleString()} →{" "}
                      {log.endOdometerKm.toLocaleString()} km
                    </TableCell>
                    <TableCell className="font-semibold">
                      {log.distanceKm.toLocaleString()} km
                    </TableCell>
                    <TableCell>{log.tripPurpose ?? "—"}</TableCell>
                    <TableCell>
                      {log.hasGap ? (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Gap ({log.gapKm > 0 ? `+${log.gapKm}` : log.gapKm} km)
                        </Badge>
                      ) : (
                        <Badge variant="outline">Contiguous</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="fuel" className="mt-4 space-y-6">
          {summary && summary.perVehicle.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {summary.perVehicle.map((pv) => (
                <Card key={pv.vehicleId}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">
                      {pv.plateNumber} · {pv.model}
                    </CardTitle>
                    <CardDescription>
                      {pv.fillUpCount} fill-ups ·{" "}
                      {(pv.totalLitersMl / 1000).toFixed(2)} L total
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Efficiency</span>
                      <span className="font-semibold">
                        {pv.kmPerLiter !== null ? `${pv.kmPerLiter} km/L` : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Cost / km</span>
                      <span className="font-semibold">
                        {pv.costPerKmMinor !== null
                          ? formatCurrencyMinor(pv.costPerKmMinor)
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total Spend</span>
                      <span className="font-semibold">
                        {formatCurrencyMinor(pv.totalCostMinor)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Odometer</TableHead>
                  <TableHead>Liters</TableHead>
                  <TableHead>Total Cost</TableHead>
                  <TableHead>Fill Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(fuelQuery.data ?? []).map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">
                      {f.plateNumber}
                    </TableCell>
                    <TableCell>{f.employeeName}</TableCell>
                    <TableCell>{f.odometerKm.toLocaleString()} km</TableCell>
                    <TableCell>{(f.litersMl / 1000).toFixed(2)} L</TableCell>
                    <TableCell className="font-semibold">
                      {formatCurrencyMinor(f.totalCostMinor)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={f.isFullTank ? "default" : "secondary"}>
                        {f.isFullTank ? "Full Tank" : "Partial"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add / Edit Vehicle Dialog */}
      <Dialog open={vehicleOpen} onOpenChange={setVehicleOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingVehicleId ? "Edit Vehicle" : "Add Vehicle"}
            </DialogTitle>
            <DialogDescription>
              Register or update a company fleet vehicle.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              upsertVehicleMutation.mutate({
                id: editingVehicleId,
                plateNumber,
                model,
                fuelType,
                tankCapacityLiters: Number(tankCapacity) || 50,
                currentOdometerKm: Number(currentOdo) || 0,
                status: vehicleStatus,
                notes: vehicleNotes || undefined,
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="v-plate">Plate Number *</Label>
                <Input
                  id="v-plate"
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-model">Model *</Label>
                <Input
                  id="v-model"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Fuel Type</Label>
                <Select
                  value={fuelType}
                  onValueChange={(v) => setFuelType(v as VehicleFuelType)}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PETROL">Petrol</SelectItem>
                    <SelectItem value="DIESEL">Diesel</SelectItem>
                    <SelectItem value="HYBRID">Hybrid</SelectItem>
                    <SelectItem value="ELECTRIC">Electric</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-tank">Tank (L)</Label>
                <Input
                  id="v-tank"
                  type="number"
                  min="1"
                  value={tankCapacity}
                  onChange={(e) => setTankCapacity(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-odo">Odometer (km)</Label>
                <Input
                  id="v-odo"
                  type="number"
                  min="0"
                  value={currentOdo}
                  onChange={(e) => setCurrentOdo(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={vehicleStatus}
                onValueChange={(v) => setVehicleStatus(v as VehicleStatus)}
              >
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
                  <SelectItem value="RETIRED">Retired</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="v-notes">Notes</Label>
              <Textarea
                id="v-notes"
                value={vehicleNotes}
                onChange={(e) => setVehicleNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={upsertVehicleMutation.isPending}
              >
                Save Vehicle
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Vehicle Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Vehicle</DialogTitle>
            <DialogDescription>
              Assign an available vehicle to an employee.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              assignVehicleMutation.mutate({
                vehicleId: assignVehicleId,
                employeeId: assignEmployeeId,
                startOdometerKm: assignStartKm
                  ? Number(assignStartKm)
                  : undefined,
                notes: assignNotes || undefined,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label>Vehicle</Label>
              <Select
                value={assignVehicleId}
                onValueChange={setAssignVehicleId}
              >
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue placeholder="Select vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {vehicleList.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.plateNumber} — {v.model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {employeesQuery.data && (
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <Select
                  value={assignEmployeeId}
                  onValueChange={setAssignEmployeeId}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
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
              <Label htmlFor="a-start">Start Odometer (km)</Label>
              <Input
                id="a-start"
                type="number"
                min="0"
                value={assignStartKm}
                onChange={(e) => setAssignStartKm(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-notes">Notes (optional)</Label>
              <Input
                id="a-notes"
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={assignVehicleMutation.isPending}
              >
                Assign
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Return Vehicle Dialog */}
      <Dialog
        open={Boolean(returnTarget)}
        onOpenChange={(open) => !open && setReturnTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Return Vehicle {returnTarget?.plateNumber}</DialogTitle>
            <DialogDescription>
              Start odometer: {returnTarget?.startOdometerKm.toLocaleString()}{" "}
              km
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!returnTarget) return;
              returnVehicleMutation.mutate({
                assignmentId: returnTarget.id,
                endOdometerKm: Number(returnOdoKm) || 0,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="r-end">Return Odometer (km) *</Label>
              <Input
                id="r-end"
                type="number"
                required
                min={returnTarget?.startOdometerKm ?? 0}
                value={returnOdoKm}
                onChange={(e) => setReturnOdoKm(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={returnVehicleMutation.isPending}
              >
                Confirm Return
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Odometer Dialog */}
      <Dialog open={odometerOpen} onOpenChange={setOdometerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Odometer Reading</DialogTitle>
            <DialogDescription>
              Monotonic validation checks start ≤ end and flags gaps.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              logOdometerMutation.mutate({
                vehicleId: odoVehicleId,
                startOdometerKm: Number(odoStartKm) || 0,
                endOdometerKm: Number(odoEndKm) || 0,
                tripPurpose: odoPurpose || undefined,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label>Vehicle</Label>
              <Select value={odoVehicleId} onValueChange={setOdoVehicleId}>
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue placeholder="Select vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {vehicleList.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.plateNumber} — {v.model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="o-start">Start (km) *</Label>
                <Input
                  id="o-start"
                  type="number"
                  required
                  min="0"
                  value={odoStartKm}
                  onChange={(e) => setOdoStartKm(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-end">End (km) *</Label>
                <Input
                  id="o-end"
                  type="number"
                  required
                  min="0"
                  value={odoEndKm}
                  onChange={(e) => setOdoEndKm(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-purpose">Trip Purpose</Label>
              <Input
                id="o-purpose"
                value={odoPurpose}
                onChange={(e) => setOdoPurpose(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={logOdometerMutation.isPending}
              >
                Save Odometer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Fuel Fill-Up Dialog */}
      <Dialog open={fuelOpen} onOpenChange={setFuelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Fuel Fill-Up</DialogTitle>
            <DialogDescription>
              Full-tank fill-ups power deterministic km/L efficiency intervals.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const litersNum = Number(fuelLiters);
              if (!Number.isFinite(litersNum) || litersNum <= 0) {
                toast.error("Please enter valid liters > 0.");
                return;
              }
              const costMinor = parseMajorToMinor(fuelCostMajor);
              if (costMinor === null) {
                toast.error("Please enter a valid non-negative fuel cost.");
                return;
              }
              logFuelMutation.mutate({
                vehicleId: fuelVehicleId,
                odometerKm: Number(fuelOdoKm) || 0,
                litersMl: Math.round(litersNum * 1000),
                totalCostMinor: costMinor,
                isFullTank: fuelIsFull,
                receiptKey: fuelReceiptKey || undefined,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label>Vehicle</Label>
              <Select value={fuelVehicleId} onValueChange={setFuelVehicleId}>
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue placeholder="Select vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {vehicleList.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.plateNumber} — {v.model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="f-odo">Odometer (km) *</Label>
                <Input
                  id="f-odo"
                  type="number"
                  required
                  min="0"
                  value={fuelOdoKm}
                  onChange={(e) => setFuelOdoKm(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-liters">Liters *</Label>
                <Input
                  id="f-liters"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={fuelLiters}
                  onChange={(e) => setFuelLiters(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-cost">Total Cost *</Label>
                <Input
                  id="f-cost"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={fuelCostMajor}
                  onChange={(e) => setFuelCostMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={fuelIsFull}
                onCheckedChange={(v) => setFuelIsFull(v === true)}
              />
              Full tank fill-up
            </label>
            <div className="space-y-1.5">
              <Label htmlFor="f-receipt">Receipt Reference (optional)</Label>
              <Input
                id="f-receipt"
                value={fuelReceiptKey}
                onChange={(e) => setFuelReceiptKey(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={logFuelMutation.isPending}
              >
                Save Fuel Log
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
