import React, { useState } from "react";
import { useTriggerScrape, useGetScrapeStatus } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Database, Play, Loader2, CheckCircle2, AlertCircle, Clock, CalendarClock } from "lucide-react";
import { formatDate } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";

function useGetScrapeSchedule() {
  return useQuery({
    queryKey: ["scrape-schedule"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/scrape/schedule`);
      if (!res.ok) throw new Error("Failed to fetch schedule");
      return res.json() as Promise<{ intervalHours: number; nextRunAt: string }>;
    },
    refetchInterval: 60_000,
  });
}

function formatTimeUntil(isoDate: string) {
  const diff = new Date(isoDate).getTime() - Date.now();
  if (diff <= 0) return "any moment";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}

export default function Scrape() {
  const { toast } = useToast();
  const [maxPages, setMaxPages] = useState<number>(5);
  const [category, setCategory] = useState<string>("");

  const { data: statusData, refetch } = useGetScrapeStatus({
    query: {
      refetchInterval: (data) =>
        data?.status === "running" || data?.status === "pending" ? 3000 : false,
    },
  });

  const { data: scheduleData } = useGetScrapeSchedule();

  const triggerScrape = useTriggerScrape({
    mutation: {
      onSuccess: () => {
        toast({ title: "Scrape job started" });
        refetch();
      },
      onError: (err) => {
        toast({
          title: "Failed to start scrape",
          description: err.error,
          variant: "destructive",
        });
      },
    },
  });

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    triggerScrape.mutate({
      data: {
        maxPages: maxPages || undefined,
        category: category || undefined,
      },
    });
  };

  const isRunning =
    statusData?.status === "running" || statusData?.status === "pending";

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Scrape Control
        </h1>
        <p className="text-muted-foreground text-sm">
          Manage data ingestion from Flippa.
        </p>
      </header>

      {/* Scheduler banner */}
      <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
        <CalendarClock className="w-5 h-5 text-primary shrink-0" />
        <div>
          <span className="font-medium text-foreground">Auto-scrape active</span>
          <span className="text-muted-foreground">
            {" "}— runs every 8 hours
            {scheduleData?.nextRunAt
              ? `. Next run ${formatTimeUntil(scheduleData.nextRunAt)} (${formatDate(scheduleData.nextRunAt)})`
              : "."}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle>Run Scrape Now</CardTitle>
            <CardDescription>Trigger a manual ingestion job.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleStart} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="maxPages">Sub-sitemaps to Sample</Label>
                <Input
                  id="maxPages"
                  type="number"
                  min={1}
                  max={50}
                  value={maxPages}
                  onChange={(e) => setMaxPages(Number(e.target.value))}
                  disabled={isRunning}
                />
                <p className="text-xs text-muted-foreground">
                  Each sub-sitemap yields ~50 listings. Default auto-scrape uses 10.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Category (Optional)</Label>
                <Input
                  id="category"
                  placeholder="e.g., saas, ecommerce"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isRunning}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={isRunning || triggerScrape.isPending}
              >
                {isRunning || triggerScrape.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Job
                    Running...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 mr-2" /> Start Ingestion Job
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Latest Job Status</CardTitle>
            <CardDescription>Status of the most recent scrape.</CardDescription>
          </CardHeader>
          <CardContent>
            {statusData ? (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <StatusIcon status={statusData.status} />
                  <div>
                    <div className="font-semibold capitalize">
                      {statusData.status}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono mt-1">
                      Job ID: {statusData.id}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="bg-secondary/30 p-3 rounded flex flex-col gap-1">
                    <span className="text-muted-foreground">Started</span>
                    <span className="font-medium">
                      {statusData.startedAt
                        ? formatDate(statusData.startedAt)
                        : "--"}
                    </span>
                  </div>
                  <div className="bg-secondary/30 p-3 rounded flex flex-col gap-1">
                    <span className="text-muted-foreground">Completed</span>
                    <span className="font-medium">
                      {statusData.completedAt
                        ? formatDate(statusData.completedAt)
                        : "--"}
                    </span>
                  </div>
                  <div className="bg-secondary/30 p-3 rounded flex flex-col gap-1">
                    <span className="text-muted-foreground">Found</span>
                    <span className="font-medium font-mono text-primary">
                      {statusData.listingsFound ?? "--"}
                    </span>
                  </div>
                  <div className="bg-secondary/30 p-3 rounded flex flex-col gap-1">
                    <span className="text-muted-foreground">New</span>
                    <span className="font-medium font-mono text-primary">
                      {statusData.listingsNew ?? "--"}
                    </span>
                  </div>
                </div>

                {statusData.error && (
                  <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20 break-all">
                    {statusData.error}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center p-8 text-muted-foreground flex flex-col items-center">
                <Database className="w-8 h-8 mb-2 opacity-20" />
                <p>No job history found.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case "running":
    case "pending":
      return <Loader2 className="w-8 h-8 text-primary animate-spin" />;
    case "completed":
      return <CheckCircle2 className="w-8 h-8 text-green-500" />;
    case "failed":
      return <AlertCircle className="w-8 h-8 text-destructive" />;
    default:
      return <Clock className="w-8 h-8 text-muted-foreground" />;
  }
}
