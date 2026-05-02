import React from "react";
import { useGetListingsStats, useListListings, getListListingsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { ExternalLink, DollarSign, TrendingUp, BarChart3, Database } from "lucide-react";
import { formatCurrency, formatNumber } from "@/lib/format";

export default function Home() {
  const { data: stats, isLoading: statsLoading } = useGetListingsStats();
  const { data: listingsData, isLoading: listingsLoading } = useListListings({ limit: 5, sortBy: "newest" });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Market Overview</h1>
        <p className="text-muted-foreground text-sm">Aggregated metrics from the latest Flippa marketplace scrape.</p>
      </header>

      {statsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}><CardContent className="p-6"><Skeleton className="h-16 w-full" /></CardContent></Card>
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard 
            title="Total Tracked Listings" 
            value={formatNumber(stats.totalListings)} 
            icon={Database} 
          />
          <StatCard 
            title="Avg Asking Price" 
            value={stats.avgPrice ? formatCurrency(stats.avgPrice) : "--"} 
            icon={DollarSign} 
          />
          <StatCard 
            title="Max Asking Price" 
            value={stats.maxPrice ? formatCurrency(stats.maxPrice) : "--"} 
            icon={TrendingUp} 
          />
          <StatCard 
            title="Total Revenue Tracked" 
            value={stats.totalRevenue ? formatCurrency(stats.totalRevenue) : "--"} 
            icon={BarChart3} 
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Recent Opportunities</h2>
            <Link href="/listings" className="text-sm text-primary hover:underline font-medium">View all listings &rarr;</Link>
          </div>
          
          <div className="bg-card border border-border rounded-lg shadow-sm overflow-hidden">
            {listingsLoading ? (
              <div className="p-8 flex justify-center"><Skeleton className="h-40 w-full" /></div>
            ) : listingsData && listingsData.listings.length > 0 ? (
              <div className="divide-y divide-border">
                {listingsData.listings.map((listing) => (
                  <Link 
                    key={listing.id} 
                    href={`/listings/${listing.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-4 hover:bg-secondary/50 transition-colors gap-4"
                  >
                    <div>
                      <div className="font-semibold text-foreground mb-1">{listing.title}</div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono">
                        <span className="bg-muted px-2 py-0.5 rounded text-foreground">{listing.category || 'Uncategorized'}</span>
                        <span>{listing.listingType || 'Unknown'}</span>
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2">
                      <div className="font-mono font-bold text-primary">
                        {listing.askingPrice ? formatCurrency(listing.askingPrice) : 'N/A'}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">
                        Profit: {listing.monthlyProfit ? formatCurrency(listing.monthlyProfit) + '/mo' : '--'}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-muted-foreground">No listings found. Run a scrape first.</div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Category Breakdown</h2>
          <Card>
            <CardContent className="p-0">
              {statsLoading ? (
                <div className="p-6 space-y-4">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              ) : stats?.categoryBreakdown && stats.categoryBreakdown.length > 0 ? (
                <div className="divide-y divide-border">
                  {stats.categoryBreakdown.slice(0, 8).map((cat) => (
                    <div key={cat.category || 'unknown'} className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors">
                      <span className="text-sm font-medium">{cat.category || 'Uncategorized'}</span>
                      <span className="font-mono text-sm text-muted-foreground">{formatNumber(cat.count)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-muted-foreground text-sm">No data available</div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function StatCard({ title, value, icon: Icon }: { title: string, value: string, icon: any }) {
  return (
    <Card className="hover-elevate transition-all border-l-4 border-l-primary">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold font-mono">{value}</div>
      </CardContent>
    </Card>
  );
}
