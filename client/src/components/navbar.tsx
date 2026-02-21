import { useAuth } from "@/lib/auth";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Search, LayoutDashboard, Home, LogIn, LogOut, Loader2, Sparkles, MessageCircle, UserPlus } from "lucide-react";

const navItems = [
  { href: "/", label: "Explore", icon: Home },
  { href: "/search", label: "AI Search", icon: Search },
  { href: "/itinerary", label: "Itinerary", icon: Sparkles },
  { href: "/icebreaker", label: "Icebreaker", icon: MessageCircle },
  { href: "/contacts", label: "Contacts", icon: UserPlus },
  { href: "/admin", label: "Admin", icon: LayoutDashboard },
];

export function Navbar() {
  const { isAuthenticated, isLoading, profile, logout } = useAuth();
  const [location] = useLocation();

  if (location === "/login" || location === "/authenticate") {
    return null;
  }

  return (
    <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center justify-between gap-4 px-4 h-14">
        <div className="flex items-center gap-1">
          <Link href="/">
            <span className="font-semibold text-lg mr-4 cursor-pointer" data-testid="link-brand">
              SXSW 2026
            </span>
          </Link>
          <nav className="flex items-center gap-1" data-testid="nav-main">
            {navItems.map((item) => {
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href}>
                  <Button
                    variant={isActive ? "secondary" : "ghost"}
                    size="sm"
                    className="gap-2"
                    data-testid={`link-nav-${item.label.toLowerCase().replace(/\s/g, "-")}`}
                  >
                    <item.icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{item.label}</span>
                  </Button>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : isAuthenticated ? (
            <>
              <span className="text-sm text-muted-foreground hidden md:inline" data-testid="text-user-email">
                {profile?.name || profile?.email}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => logout()}
                data-testid="button-logout"
              >
                <LogOut className="h-4 w-4 mr-2" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </>
          ) : (
            <Link href="/login">
              <Button variant="outline" size="sm" data-testid="button-login">
                <LogIn className="h-4 w-4 mr-2" />
                Sign in
              </Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
