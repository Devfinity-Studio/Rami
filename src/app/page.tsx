"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Activity, ArrowRight, Database, RefreshCw, Server } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface HealthResponse {
  ok: boolean;
  db: {
    connected: boolean;
    rolesCount: number;
    usersCount: number;
    error?: string;
  };
  redis: {
    connected: boolean;
    error?: string;
  };
  timestamp: string;
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data = (await res.json()) as HealthResponse;
      setHealth(data);
      if (data.ok) {
        toast.success("All systems operational");
      } else {
        toast.error("System health check reported degraded services");
      }
    } catch {
      toast.error("Failed to reach /api/health");
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Card className="w-full max-w-lg border-border bg-card shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-xl font-semibold">
                Rami Operations
              </CardTitle>
            </div>
            <Badge variant={health?.ok ? "default" : "secondary"}>
              {health === null
                ? "Walking Skeleton"
                : health.ok
                  ? "Healthy"
                  : "Degraded"}
            </Badge>
          </div>
          <CardDescription>
            Phase 1 foundation health probe for Neon Postgres and Upstash Redis.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-secondary/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Database className="h-4 w-4" aria-hidden="true" />
                  Neon Postgres
                </span>
                <Badge
                  variant={
                    health === null
                      ? "outline"
                      : health.db.connected
                        ? "default"
                        : "destructive"
                  }
                >
                  {health === null
                    ? "Pending"
                    : health.db.connected
                      ? "Connected"
                      : "Error"}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-foreground">
                {health
                  ? `${health.db.rolesCount} roles · ${health.db.usersCount} users`
                  : "Click refresh to verify database"}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-secondary/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Server className="h-4 w-4" aria-hidden="true" />
                  Upstash Redis
                </span>
                <Badge
                  variant={
                    health === null
                      ? "outline"
                      : health.redis.connected
                        ? "default"
                        : "destructive"
                  }
                >
                  {health === null
                    ? "Pending"
                    : health.redis.connected
                      ? "Connected"
                      : "Error"}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-foreground">
                {health
                  ? health.redis.connected
                    ? "Round-trip ping verified"
                    : (health.redis.error ?? "Connection failed")
                  : "Click refresh to verify cache"}
              </p>
            </div>
          </div>

          {health?.timestamp ? (
            <p className="text-xs text-muted-foreground">
              Last checked: {new Date(health.timestamp).toLocaleString()}
            </p>
          ) : null}
        </CardContent>

        <CardFooter className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          <Button
            type="button"
            onClick={checkHealth}
            disabled={loading}
            className="min-h-[44px] w-full sm:w-auto"
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {loading ? "Checking..." : "Refresh System Status"}
          </Button>

          <Button
            asChild
            variant="outline"
            className="min-h-[44px] w-full sm:w-auto"
          >
            <Link href="/login">
              Sign In
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
