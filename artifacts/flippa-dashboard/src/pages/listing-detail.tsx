import React from "react";
import { useRoute, Link } from "wouter";
import { useGetListing, getGetListingQueryKey } from "@workspace/api-client-react";
import { formatCurrency, formatNumber, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ExternalLink, Activity, DollarSign, Calendar, TrendingUp } from "lucide-react";

export default function ListingDetail() {
  const [, params] = useRoute("/listings/:id");
  const id = Number(params?.id);

  const { data: listing, isLoading, error } = useGetListing(id, {
    query: {
      enabled: !!id,
      queryKey: getGetListingQueryKey(id),
    }
  });

  if (isLoading) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <Skeleton className="h-8 w-1/4" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="p-6 max-w-5xl mx-auto text-center space-y-4">
        <h2 className="text-xl font-bold">Listing not found</h2>
        <Link href="/listings">
          <Button variant="outline"><ArrowLeft className="w-4 h-4 mr-2" /> Back to Listings</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      <Link href="/listings" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="w-4 h-4 mr-2" /> Back to Listings
      </Link>

      <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div className="space-y-4 flex-1">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{listing.listingType || 'Unknown Type'}</Badge>
            <Badge variant="outline">{listing.category || 'Uncategorized'}</Badge>
            {listing.monetization && <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">{listing.monetization}</Badge>}
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{listing.title}</h1>
          <p className="text-muted-foreground leading-relaxed max-w-3xl">
            {listing.description || 'No description provided.'}
          </p>
        </div>

        <Card className="w-full md:w-80 shrink-0 border-primary/20 shadow-md bg-card/50">
          <CardContent className="p-6 space-y-6">
            <div>
              <div className="text-sm font-medium text-muted-foreground mb-1">Asking Price</div>
              <div className="text-4xl font-bold font-mono text-primary">
                {listing.askingPrice ? formatCurrency(listing.askingPrice) : 'N/A'}
              </div>
            </div>
            
            <a 
              href={listing.listingUrl} 
              target="_blank" 
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center p-2 bg-primary text-primary-foreground rounded hover:opacity-90 transition-opacity font-medium gap-2"
            >
              View on Flippa <ExternalLink className="w-4 h-4" />
            </a>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <MetricBox label="Monthly Profit" value={listing.monthlyProfit ? formatCurrency(listing.monthlyProfit) : '--'} icon={DollarSign} />
        <MetricBox label="Monthly Revenue" value={listing.monthlyRevenue ? formatCurrency(listing.monthlyRevenue) : '--'} icon={TrendingUp} />
        <MetricBox label="Monthly Pageviews" value={listing.monthlyPageviews ? formatNumber(listing.monthlyPageviews) : '--'} icon={Activity} />
        <MetricBox label="Business Age" value={listing.businessAge || '--'} icon={Calendar} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Metadata</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="flex flex-col">
            <span className="text-muted-foreground">Flippa ID</span>
            <span className="font-mono">{listing.flippaId}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Original URL</span>
            <a href={listing.url} target="_blank" rel="noreferrer" className="text-primary hover:underline break-all truncate">
              {listing.url || listing.listingUrl}
            </a>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Listed At</span>
            <span>{listing.listedAt ? formatDate(listing.listedAt) : 'Unknown'}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Scraped At</span>
            <span>{formatDate(listing.scrapedAt)}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function MetricBox({ label, value, icon: Icon }: { label: string, value: string | React.ReactNode, icon: any }) {
  return (
    <div className="bg-card border border-border rounded-lg p-5 flex flex-col justify-center space-y-2 hover-elevate transition-all">
      <div className="flex items-center gap-2 text-muted-foreground text-sm font-medium">
        <Icon className="w-4 h-4" />
        {label}
      </div>
      <div className="text-xl font-bold font-mono text-foreground">{value}</div>
    </div>
  );
}
