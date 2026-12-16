import { Switch, Route, Router as WouterRouter } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "@/pages/dashboard";
import BuyerSearchesIndex from "@/pages/buyer-searches/index";
import BuyerSearchDetail from "@/pages/buyer-searches/[id]";
import PropertyDetail from "@/pages/property-detail";
import TownDetail from "@/pages/town-detail";
import TownInsights from "@/pages/town-insights";
import NotFound from "@/pages/not-found";
import { AiChat } from "@/components/ai-chat";
import { TeamGate } from "@/components/team-gate";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/buyer-searches" component={BuyerSearchesIndex} />
      <Route path="/buyer-searches/:id" component={BuyerSearchDetail} />
      <Route path="/insights" component={TownInsights} />
      <Route path="/town-insights" component={TownInsights} />
      <Route path="/property/:id" component={PropertyDetail} />
      <Route path="/town/:townName" component={TownDetail} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <TeamGate>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <AiChat />
        </TeamGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
