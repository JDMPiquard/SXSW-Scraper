import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { Navbar } from "@/components/navbar";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import AiSearch from "@/pages/ai-search";
import Home from "@/pages/home";
import Login from "@/pages/login";
import Authenticate from "@/pages/authenticate";
import ItineraryPlayground from "@/pages/itinerary-playground";
import Icebreaker from "@/pages/icebreaker";
import Contacts from "@/pages/contacts";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/admin" component={Dashboard} />
      <Route path="/search" component={AiSearch} />
      <Route path="/itinerary" component={ItineraryPlayground} />
      <Route path="/icebreaker" component={Icebreaker} />
      <Route path="/contacts" component={Contacts} />
      <Route path="/login" component={Login} />
      <Route path="/authenticate" component={Authenticate} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <div className="min-h-screen flex flex-col">
            <Navbar />
            <main className="flex-1">
              <Router />
            </main>
          </div>
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
