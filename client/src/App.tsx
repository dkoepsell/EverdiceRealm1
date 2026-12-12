import { Switch, Route, Redirect, useLocation } from "wouter";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth";
import { AudioProvider } from "@/hooks/use-audio";
import AudioEventBridge from "@/components/audio/AudioEventBridge";
import { ProtectedRoute } from "./lib/protected-route";
import { createWSConnection } from "./lib/websocket";
import { useBadgeNotifications } from "@/hooks/use-badge-notifications";
import { useEffect, lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import CoAdminBanner from "@/components/layout/CoAdminBanner";
import GuestBanner from "@/components/layout/GuestBanner";
import { WhatsNewModal } from "@/components/whats-new/WhatsNew";
import InvitationAlert from "@/components/InvitationAlert";
import CampaignInvitationAlert from "@/components/CampaignInvitationAlert";
import JoinCampaign from "@/pages/join-campaign";
import parchmentFrame from "@assets/image_1768600727955.png";
import { FeedbackWidget } from "@/components/ui/feedback-widget";
import { useVisitTracking } from "@/hooks/use-visit-tracking";
import { metaForPath } from "@shared/seo";
import { useClickTracking } from "@/hooks/use-click-tracking";

import NotFound from "@/pages/not-found";
import LandingPage from "@/pages/landing";
import AuthPage from "@/pages/auth-page";
const BarrowClaimPage = lazy(() => import("@/pages/barrow-claim"));

const Dashboard = lazy(() => import("@/pages/dashboard"));
const Characters = lazy(() => import("@/pages/characters"));
const Campaigns = lazy(() => import("@/pages/campaigns"));
const ChroniclesPage = lazy(() => import("@/pages/chronicles"));
const DiceRoller = lazy(() => import("@/pages/dice-roller"));
const DMToolkit = lazy(() => import("@/pages/dm-toolkit"));
const LearnPage = lazy(() => import("@/pages/learn"));
const DnDGuidePage = lazy(() => import("@/pages/dnd-guide"));
const RulesIndexPage = lazy(() => import("@/pages/rules").then((m) => ({ default: m.RulesIndexPage })));
const RulePage = lazy(() => import("@/pages/rules").then((m) => ({ default: m.RulePage })));
const SharedHeroPage = lazy(() => import("@/pages/share").then((m) => ({ default: m.SharedHeroPage })));
const SharedTalePage = lazy(() => import("@/pages/share").then((m) => ({ default: m.SharedTalePage })));
const DmPathPage = lazy(() => import("@/pages/dm-path"));
const WorldMapPage = lazy(() => import("@/pages/world-map"));
const CAMLPage = lazy(() => import("@/pages/CAMLPage"));
const CommunityPage = lazy(() => import("@/pages/community"));
const AdminPage = lazy(() => import("@/pages/admin"));
const AdminWorldBlocksPage = lazy(() => import("@/pages/admin-world-blocks"));
const LegalPage = lazy(() => import("@/pages/legal"));
const TavernPage = lazy(() => import("@/pages/tavern"));
const ProfilePage = lazy(() => import("@/pages/profile"));
const HearthPage = lazy(() => import("@/pages/hearth"));
const BeginPage = lazy(() => import("@/pages/begin"));
const DMGuidePage = lazy(() => import("@/pages/dm-guide"));
const TradingPostPage = lazy(() => import("@/pages/trading-post"));
const WanderPage = lazy(() => import("@/pages/wander"));
const DelvePage = lazy(() => import("@/pages/delve"));
const AISettingsPage = lazy(() => import("@/pages/ai-settings"));
const HowItWorks = lazy(() => import("@/pages/how-it-works"));
const WhatsNewPage = lazy(() => import("@/pages/whats-new"));
const BlogPage = lazy(() => import("@/pages/blog"));

function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
    </div>
  );
}

// Mounts hooks that need auth context (inside AuthProvider)
function AuthAwareEffects() {
  useBadgeNotifications();
  return null;
}

function Router() {
  // Deliberately here rather than in AuthAwareEffects: visit tracking has to run
  // for logged-out traffic, which is the whole point of it.
  useVisitTracking();
  // Keyed into the page-level ErrorBoundary below so that navigating away from
  // a crashed page clears the error instead of trapping the player on it.
  const [location] = useLocation();
  useClickTracking();
  // The server writes each page's title into the first page load (server/seo.ts);
  // keep it right as the player moves between pages without a reload.
  useEffect(() => {
    document.title = metaForPath(location).title;
  }, [location]);

  return (
    <div className="flex flex-col min-h-screen relative">
      <div 
        className="fixed inset-0 pointer-events-none z-0 opacity-[0.12] dark:opacity-[0.08]"
        style={{
          backgroundImage: `url(${parchmentFrame})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
          // NOTE: no `backgroundAttachment: 'fixed'` — this element is already position:fixed
          // (pinned to the viewport), so the attachment was redundant AND forced a full-viewport
          // main-thread repaint on every scroll frame (severe jank on high-DPI displays).
        }}
      />
      <CoAdminBanner />
      <GuestBanner />
      <WhatsNewModal />
      <Navbar />
      <InvitationAlert />
      <CampaignInvitationAlert />
      <main className="flex-grow relative z-10">
        <ErrorBoundary label="page" resetKey={location}>
        <Suspense fallback={<PageLoader />}>
          <Switch>
            <Route path="/" component={LandingPage} />
            <ProtectedRoute path="/dashboard" component={Dashboard} />
            <ProtectedRoute path="/play" component={Dashboard} />
            <ProtectedRoute path="/begin" component={BeginPage} />
            <ProtectedRoute path="/characters" component={Characters} />
            <ProtectedRoute path="/campaigns" component={Campaigns} />
            <ProtectedRoute path="/chronicles" component={ChroniclesPage} />
            <ProtectedRoute path="/chronicles/:id" component={ChroniclesPage} />
            {/* Learning is open to visitors and search engines: the Learning Center,
                the beginner's guide and the dice tray read without an account. Anything
                that saves (badges, roll history) still checks for a signed-in player. */}
            <Route path="/dice-roller" component={DiceRoller} />
            <ProtectedRoute path="/dm-toolkit" component={DMToolkit} />
            <Route path="/learn" component={LearnPage} />
            <Route path="/dnd-guide" component={DnDGuidePage} />
            <Route path="/rules" component={RulesIndexPage} />
            <Route path="/rules/:slug" component={RulePage} />
            <Route path="/hero/:token" component={SharedHeroPage} />
            <Route path="/tale/:token" component={SharedTalePage} />
            <ProtectedRoute path="/dm-path" component={DmPathPage} />
            <Route path="/world-map" component={WorldMapPage} />
            {/* One Community destination. /bulletin and /groups are kept as
                redirects so existing links and bookmarks still resolve. */}
            <ProtectedRoute path="/community" component={CommunityPage} />
            <Route path="/bulletin"><Redirect to="/community?tab=find-a-game" /></Route>
            <Route path="/groups"><Redirect to="/community?tab=guilds" /></Route>
            <ProtectedRoute path="/tavern" component={TavernPage} />
            <ProtectedRoute path="/hearth" component={HearthPage} />
            <Route path="/trading-post" component={TradingPostPage} />
            <ProtectedRoute path="/wander" component={WanderPage} />
            <ProtectedRoute path="/delve" component={DelvePage} />
            <Route path="/caml" component={CAMLPage} />
            <ProtectedRoute path="/admin" component={AdminPage} />
            <ProtectedRoute path="/admin/world-blocks" component={AdminWorldBlocksPage} />
            <ProtectedRoute path="/profile" component={ProfilePage} />
            <ProtectedRoute path="/ai-settings" component={AISettingsPage} />
            <Route path="/how-it-works" component={HowItWorks} />
            <Route path="/whats-new" component={WhatsNewPage} />
            <Route path="/dm-guide" component={DMGuidePage} />
            <Route path="/blog" component={BlogPage} />
            <Route path="/legal" component={LegalPage} />
            <Route path="/auth" component={AuthPage} />
            {/* The Barrow Mouth (client/public/barrow) hands its hero over here. */}
            <Route path="/barrow-claim" component={BarrowClaimPage} />
            {/* Invite links land here; the invitee picks their own character */}
            <Route path="/join/:code" component={JoinCampaign} />
            <Route path="/join-campaign/:code" component={JoinCampaign} />
            <Route path="/join" component={JoinCampaign} />
            <Route component={NotFound} />
          </Switch>
        </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}

function App() {
  useEffect(() => {
    createWSConnection();
    
    const wsHealthCheck = setInterval(() => {
      createWSConnection();
    }, 30000);
    
    const handleOnline = () => {
      createWSConnection(true);
    };
    
    window.addEventListener('online', handleOnline);
    
    return () => {
      clearInterval(wsHealthCheck);
      window.removeEventListener('online', handleOnline);
    };
  }, []);
  
  return (
    // Outermost backstop: the page-level boundary inside <Router /> handles most
    // crashes while keeping the navbar usable, but a throw in the chrome itself
    // (navbar, providers, alerts) would sail past it and blank the app.
    <ErrorBoundary label="root">
      <QueryClientProvider client={queryClient}>
        <ThemeProvider attribute="class" defaultTheme="dark" themes={["dark", "light", "eink"]} enableSystem={false}>
          <TooltipProvider>
            <AudioProvider>
              <AuthProvider>
                <AuthAwareEffects />
                <AudioEventBridge />
                <Toaster />
                <Router />
                <FeedbackWidget variant="floating" />
              </AuthProvider>
            </AudioProvider>
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
