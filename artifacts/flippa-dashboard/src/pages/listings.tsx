import React, { useState } from "react";
import { useListListings } from "@workspace/api-client-react";
import { Link } from "wouter";
import { formatCurrency } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, SlidersHorizontal, ArrowUpDown } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function Listings() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "price_asc" | "price_desc">("newest");
  const [searchInput, setSearchInput] = useState("");

  const { data, isLoading } = useListListings({
    page,
    limit: 20,
    search: search || undefined,
    sortBy,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput);
    setPage(1);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">All Listings</h1>
          <p className="text-muted-foreground text-sm">Browse and filter scraped data from the marketplace.</p>
        </div>
        
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              type="search" 
              placeholder="Search listings..." 
              className="pl-8 w-full md:w-[250px]"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Sort By" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="price_desc">Highest Price</SelectItem>
              <SelectItem value="price_asc">Lowest Price</SelectItem>
            </SelectContent>
          </Select>
        </form>
      </div>

      <div className="bg-card border border-border rounded-lg shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-secondary/50 border-b border-border">
              <tr>
                <th className="px-4 py-3 font-medium">Title & Category</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium text-right">Asking Price</th>
                <th className="px-4 py-3 font-medium text-right">Profit / mo</th>
                <th className="px-4 py-3 font-medium text-right">Revenue / mo</th>
                <th className="px-4 py-3 font-medium">Age</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Loading data...
                  </td>
                </tr>
              ) : data && data.listings.length > 0 ? (
                data.listings.map((listing) => (
                  <tr key={listing.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/listings/${listing.id}`} className="font-semibold text-foreground hover:text-primary transition-colors block">
                        {listing.title}
                      </Link>
                      <div className="text-xs text-muted-foreground mt-0.5">{listing.category || 'N/A'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="bg-secondary text-secondary-foreground px-2 py-1 rounded text-xs">
                        {listing.listingType || 'Unknown'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-primary">
                      {listing.askingPrice ? formatCurrency(listing.askingPrice) : '--'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted-foreground">
                      {listing.monthlyProfit ? formatCurrency(listing.monthlyProfit) : '--'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted-foreground">
                      {listing.monthlyRevenue ? formatCurrency(listing.monthlyRevenue) : '--'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {listing.businessAge || '--'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No listings found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        
        {data && data.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border flex items-center justify-between bg-secondary/20">
            <span className="text-sm text-muted-foreground">
              Showing page {data.page} of {data.totalPages}
            </span>
            <div className="flex gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Previous
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setPage(p => Math.min(data.totalPages, p + 1))}
                disabled={page === data.totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
