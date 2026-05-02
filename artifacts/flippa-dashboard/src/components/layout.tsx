import React from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, List, Activity, Database, LogOut, ChevronDown } from "lucide-react";
import { useAuth } from "@/contexts/auth";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location, navigate] = useLocation();
  const { user, logout } = useAuth();

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/listings", label: "Listings", icon: List },
    { href: "/scrape", label: "Scrape Data", icon: Database },
  ];

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      <aside className="w-full md:w-64 bg-card border-r border-border shrink-0 flex flex-col">
        <div className="h-16 flex items-center px-6 border-b border-border">
          <div className="flex items-center gap-2 text-primary font-bold text-xl tracking-tight">
            <Activity className="w-6 h-6" />
            <span>FlippaIntel</span>
          </div>
        </div>
        <nav className="flex-1 py-4 px-3 space-y-1">
          {navItems.map((item) => {
            const isActive = location === item.href || (item.href === "/dashboard" && location === "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors text-sm font-medium ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-border">
          {user && (
            <div className="flex items-center gap-2 px-2 py-2 rounded-md hover:bg-secondary group cursor-pointer" onClick={handleLogout}>
              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold shrink-0">
                {user.email[0].toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate text-foreground">{user.email}</p>
                <p className="text-[10px] text-muted-foreground">Subscriber</p>
              </div>
              <LogOut className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground shrink-0" />
            </div>
          )}
          <p className="text-[10px] text-muted-foreground font-mono px-2 mt-2">System Status: Online</p>
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-auto">
        {children}
      </main>
    </div>
  );
}
