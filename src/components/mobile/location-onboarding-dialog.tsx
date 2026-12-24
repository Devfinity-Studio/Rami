"use client";

import { BatteryCharging, MapPin, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface LocationOnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAllowTracking: () => void;
  onSkipTracking: () => void;
}

export function LocationOnboardingDialog({
  open,
  onOpenChange,
  onAllowTracking,
  onSkipTracking,
}: LocationOnboardingDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-6 sm:max-w-[440px]">
        <DialogHeader className="space-y-2 text-left">
          <div className="flex items-center gap-2 text-primary">
            <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />
            <DialogTitle className="text-xl font-semibold">
              Shift-Coupled Location Tracking
            </DialogTitle>
          </div>
          <DialogDescription className="text-sm text-muted-foreground">
            Review how Rami uses background location while you are on shift.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-3 py-2 text-sm text-foreground">
          <li className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>
              <strong className="font-semibold">
                Only during active shifts:
              </strong>{" "}
              Tracking starts when you check in and stops automatically when you
              check out.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <WifiOff
              className="mt-0.5 h-4 w-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>
              <strong className="font-semibold">Offline-resilient:</strong>{" "}
              Pings are saved locally when signal drops and synced when you
              reconnect.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <BatteryCharging
              className="mt-0.5 h-4 w-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>
              <strong className="font-semibold">
                Battery &amp; privacy friendly:
              </strong>{" "}
              An active notification is shown on Android, and administrators can
              revoke tracking at any time.
            </span>
          </li>
        </ul>

        <DialogFooter className="flex-col gap-2 pt-2 sm:flex-col">
          <Button
            type="button"
            onClick={onAllowTracking}
            className="min-h-[44px] w-full"
          >
            Allow Shift Tracking
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onSkipTracking}
            className="min-h-[44px] w-full"
          >
            Continue Without Background GPS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
