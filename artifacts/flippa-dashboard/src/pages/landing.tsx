import { useState } from "react";
import { useLocation } from "wouter";
import { Activity, TrendingUp, Search, BarChart3, RefreshCw, Lock, ChevronRight, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";

export default function Landing() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notSubscribed, setNotSubscribed] = useState(false);
  const [subscribeUrl, setSubscribeUrl] = useState("https://beehiiv.com");
  const { login } = useAuth();
  const [, navigate] = useLocation();

  async function handleAccess(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    setNotSubscribed(false);

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();

      if (res.ok) {
        login(data.token, data.user);
        navigate("/dashboard");
      } else if (data.error === "not_subscribed") {
        setNotSubscribed(true);
        if (data.subscribeUrl) setSubscribeUrl(data.subscribeUrl);
      } else {
        setError(data.message ?? data.error ?? "Something went wrong.");
      }
    } catch {
      setError("Could not connect to server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-primary font-bold text-xl tracking-tight">
          <Activity className="w-6 h-6" />
          <span>FlippaIntel</span>
        </div>
        <span className="text-xs text-muted-foreground bg-secondary px-3 py-1 rounded-full">
          Free for newsletter subscribers
        </span>
      </header>

      <main className="flex-1 flex flex-col">
        <section className="flex flex-col items-center justify-center text-center px-6 pt-20 pb-16 gap-6 max-w-3xl mx-auto">
          <div className="flex items-center gap-2 bg-primary/10 text-primary text-sm font-medium px-4 py-1.5 rounded-full border border-primary/20">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Updated every 8 hours automatically</span>
          </div>

          <h1 className="text-5xl font-extrabold tracking-tight leading-tight">
            Real-time Flippa<br />
            <span className="text-primary">Marketplace Intelligence</span>
          </h1>

          <p className="text-lg text-muted-foreground max-w-xl">
            FlippaIntel scrapes and aggregates live listings from Flippa — giving you searchable,
            filterable data on online businesses for sale. 500+ listings. Zero manual work.
          </p>

          <form onSubmit={handleAccess} className="w-full max-w-md flex flex-col gap-3 mt-2">
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your newsletter email"
                className="flex-1 rounded-md border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-5 py-2.5 rounded-md hover:bg-primary/90 transition-colors disabled:opacity-60 whitespace-nowrap text-sm"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>Access Dashboard <ChevronRight className="w-4 h-4" /></>
                )}
              </button>
            </div>

            {error && (
              <p className="text-sm text-destructive text-center">{error}</p>
            )}

            {notSubscribed && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md px-4 py-3 text-sm text-amber-800 dark:text-amber-300 text-center">
                <p className="font-medium mb-1">Not subscribed yet?</p>
                <p className="text-xs mb-2 text-amber-700 dark:text-amber-400">
                  Subscribe to the newsletter for free access, then come back here.
                </p>
                <a
                  href={subscribeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-amber-600 text-white text-xs font-semibold px-4 py-1.5 rounded-md hover:bg-amber-700 transition-colors"
                >
                  Subscribe Free <ChevronRight className="w-3 h-3" />
                </a>
              </div>
            )}

            <p className="text-xs text-muted-foreground text-center">
              Already subscribed? Enter your email to access instantly. No password needed.
            </p>
          </form>
        </section>

        <section className="bg-secondary/40 border-t border-border py-16 px-6">
          <div className="max-w-5xl mx-auto">
            <h2 className="text-center text-2xl font-bold mb-10">Everything you need to find great deals</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  icon: RefreshCw,
                  title: "Auto-scraped every 8 hours",
                  desc: "Fresh listings pulled directly from Flippa's sitemap. You never need to check manually.",
                },
                {
                  icon: Search,
                  title: "Search & filter",
                  desc: "Filter by category, price range, revenue, profit, and listing type to find exactly what you want.",
                },
                {
                  icon: BarChart3,
                  title: "Market analytics",
                  desc: "See price distributions, category breakdowns, average multiples, and revenue stats at a glance.",
                },
                {
                  icon: TrendingUp,
                  title: "Revenue & profit data",
                  desc: "Monthly revenue, profit, and pageview figures scraped directly from each listing.",
                },
                {
                  icon: Lock,
                  title: "Free for subscribers",
                  desc: "No credit card. No paywall. Just subscribe to the newsletter and you're in.",
                },
                {
                  icon: Activity,
                  title: "500+ listings tracked",
                  desc: "Growing database of Flippa listings across SaaS, content sites, ecommerce, and more.",
                },
              ].map(({ icon: Icon, title, desc }) => (
                <div key={title} className="bg-card border border-border rounded-xl p-5 flex flex-col gap-3">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Icon className="w-4.5 h-4.5 text-primary" />
                  </div>
                  <h3 className="font-semibold text-sm">{title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-6 py-6 text-center text-xs text-muted-foreground">
        FlippaIntel — Free marketplace intelligence for newsletter subscribers
      </footer>
    </div>
  );
}
