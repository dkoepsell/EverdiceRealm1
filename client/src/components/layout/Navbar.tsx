import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import AudioControls from "@/components/audio/AudioControls";
import ThemeToggle from "@/components/layout/ThemeToggle";
import { useAuth } from "@/hooks/use-auth";
import { getQueryFn } from "@/lib/queryClient";
import { GraphicalMenuItem } from "@/expansions/graphical/controls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { 
  Loader2, 
  Play, 
  Users, 
  BookOpen, 
  Map, 
  Wrench,
  MoreHorizontal,
  LogOut,
  User,
  Dice5,
  FileCode,
  MessageSquare,
  Shield,
  Menu,
  Settings,
  X,
  Home,
  Beer,
  Flame,
  Store,
  Compass,
  Pickaxe,
  Brain,
  Users2,
  Newspaper
, GraduationCap } from "lucide-react";

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [location] = useLocation();
  const { user, isLoading, logoutMutation } = useAuth();
  
  const toggleMobileMenu = () => {
    setMobileMenuOpen(!mobileMenuOpen);
  };

  const handleLogout = () => {
    logoutMutation.mutate();
  };
  
  // Query for pending group invitations
  const { data: pendingInvitations = [] } = useQuery<any[]>({
    queryKey: ['/api/invitations/pending'],
    queryFn: getQueryFn({ on401: "returnNull" }),
    select: (d) => d ?? [], // 401 → null; a "= []" default only catches undefined
    enabled: !!user,
    refetchInterval: 30000, // Refresh every 30 seconds
  });
  
  const pendingInvitationCount = pendingInvitations?.length || 0;
  
  // Fetch campaigns to check if user has DM permissions
  const { data: campaigns = [] } = useQuery<any[]>({
    queryKey: ['/api/campaigns'],
    queryFn: getQueryFn({ on401: "returnNull" }),
    select: (d) => d ?? [], // 401 → null; a "= []" default only catches undefined
    enabled: !!user,
  });
  
  // Check if user owns any campaigns (is a DM)
  const hasDMCampaigns = campaigns.length > 0;
  
  // Four pillars. Playtest feedback: "you've got a lot of content... it can be
  // confusing, you should try to simplify the top level options."
  //
  // What used to be 5 main links + an 11-item "More" dropdown is now four
  // destinations. The town/exploration surfaces (Wander, Delve, Tavern, Trading
  // Post, World Map) are character-context actions, so they live on the Play
  // page as cards rather than as top-level destinations. Every old route still
  // resolves — only the nav surface shrank.
  const mainNavLinks = user ? [
    { name: "Home", path: "/dashboard", icon: Home },
    { name: "Play", path: "/play", icon: Play },
    { name: "Characters", path: "/characters", icon: Users },
    { name: "Community", path: "/community", icon: Users2 },
    { name: "Run a Game", path: "/dm-toolkit", icon: Wrench },
  ] : [];

  // Players lost Wander, Delve and the Tavern when they were cards on the Play
  // page only (the redesigned Home and play view buried them). One "Explore"
  // menu keeps the top level small while making them reachable from anywhere.
  const exploreLinks = user ? [
    { name: "Wander", path: "/wander", icon: Compass },
    { name: "Delve", path: "/delve", icon: Pickaxe },
    { name: "Tavern", path: "/tavern", icon: Beer },
    { name: "Trading Post", path: "/trading-post", icon: Store },
    { name: "World Map", path: "/world-map", icon: Map },
    { name: "Become a DM", path: "/dm-path", icon: GraduationCap },
  ] : [];
  const exploreActive = exploreLinks.some((l) => location === l.path);
  
  const publicLinks = [
    { name: "Play", path: "/auth", icon: Play },
    { name: "Run a Game", path: "/auth", icon: Compass },
    { name: "Learn to Play", path: "/learn", icon: BookOpen },
    { name: "Blog", path: "/blog", icon: Newspaper },
  ];

  const isActive = (path: string) => {
    return location === path;
  };
  // Home must always show Home, even after you've been playing (the dashboard
  // otherwise remembers you were in an adventure and reopens it).
  const goHome = () => {
    try { sessionStorage.removeItem('everdice_in_play'); } catch { /* private mode */ }
    window.dispatchEvent(new Event('everdice:home'));
  };

  return (
    <header className="bg-gradient-to-r from-primary to-primary-dark shadow-lg relative z-50">
      <div className="container mx-auto px-4 py-3">
        <div className="flex justify-between items-center">
          <Link href="/">
            <div className="flex items-center space-x-2 cursor-pointer group">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-8 h-8 text-amber-400 group-hover:text-amber-300 transition-colors"
              >
                <path
                  d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 2V22M12 2L19 19.5M12 2L5 19.5M2 12H22M6 7H18M6 17H18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="font-fantasy text-2xl font-bold text-amber-400 group-hover:text-amber-300 transition-colors">
                Everdice
              </span>
            </div>
          </Link>
          
          <nav className="hidden lg:flex items-center space-x-1">
            {mainNavLinks.map((link) => {
              const Icon = link.icon;
              // Group invites used to badge the "More" dropdown, which pointed
              // nowhere useful. They belong on Community, which owns Guilds.
              const showBadge = link.path === '/community' && pendingInvitationCount > 0;
              return (
                <Link key={link.path} href={link.path} onClick={link.path === '/dashboard' ? goHome : undefined}>
                  <Button
                    variant={isActive(link.path) ? "secondary" : "ghost"}
                    className={`relative ${isActive(link.path)
                      ? 'bg-white/20 text-white'
                      : 'text-white/90 hover:text-white hover:bg-white/10'
                    } transition-all`}
                  >
                    <Icon className="h-4 w-4 mr-2" />
                    {link.name}
                    {showBadge && (
                      <Badge className="absolute -top-1 -right-1 h-5 w-5 p-0 flex items-center justify-center bg-red-500 text-white text-xs">
                        {pendingInvitationCount}
                      </Badge>
                    )}
                  </Button>
                </Link>
              );
            })}
            
            {!user && publicLinks.map((link) => {
              const Icon = link.icon;
              return (
                <Link key={link.path} href={link.path}>
                  <Button
                    variant={isActive(link.path) ? "secondary" : "ghost"}
                    className={`${isActive(link.path) 
                      ? 'bg-white/20 text-white' 
                      : 'text-white/90 hover:text-white hover:bg-white/10'
                    } transition-all`}
                  >
                    <Icon className="h-4 w-4 mr-2" />
                    {link.name}
                  </Button>
                </Link>
              );
            })}
            
            {exploreLinks.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant={exploreActive ? "secondary" : "ghost"}
                    className={exploreActive ? 'bg-white/20 text-white' : 'text-white/90 hover:text-white hover:bg-white/10'}
                    data-testid="nav-explore"
                  >
                    <Compass className="h-4 w-4 mr-2" />
                    Explore
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {exploreLinks.map((link) => {
                    const Icon = link.icon;
                    return (
                      <DropdownMenuItem key={link.path} asChild>
                        <Link href={link.path} className="flex items-center cursor-pointer" data-testid={`nav-explore-${link.path.slice(1)}`}>
                          <Icon className="h-4 w-4 mr-2" />
                          {link.name}
                        </Link>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {(user?.isAdmin || user?.isCoAdmin) && (
              <Link href="/admin">
                <Button
                  variant="ghost"
                  className="text-amber-300 hover:text-amber-200 hover:bg-white/10"
                >
                  <Shield className="h-4 w-4 mr-2" />
                  Admin
                </Button>
              </Link>
            )}
          </nav>
          
          <div className="flex items-center space-x-3">
            <span className="text-white">
              <AudioControls />
            </span>
            <ThemeToggle />
            <button
              className="lg:hidden text-white p-2 hover:bg-white/10 rounded-lg transition-colors"
              onClick={toggleMobileMenu}
              aria-label="Toggle mobile menu"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
            
            <div className="hidden lg:flex items-center space-x-3">
              {isLoading ? (
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              ) : user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger className="focus:outline-none">
                    {user.avatarUrl ? (
                      <img 
                        src={user.avatarUrl} 
                        alt={user.username}
                        className="w-10 h-10 rounded-full border-2 border-amber-400 object-cover hover:border-amber-300 transition-colors cursor-pointer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full border-2 border-amber-400 bg-primary-light flex items-center justify-center text-white font-semibold text-lg uppercase hover:border-amber-300 transition-colors cursor-pointer">
                        {user.username.charAt(0)}
                      </div>
                    )}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium">{user.username}</p>
                        <p className="text-xs text-muted-foreground">Adventurer</p>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/characters" className="flex items-center cursor-pointer">
                        <User className="h-4 w-4 mr-2" />
                        My Characters
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/campaigns" className="flex items-center cursor-pointer">
                        <Play className="h-4 w-4 mr-2" />
                        My Adventures
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/dice-roller" className="flex items-center cursor-pointer">
                        <Dice5 className="h-4 w-4 mr-2" />
                        Dice Roller
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/learn" className="flex items-center cursor-pointer">
                        <BookOpen className="h-4 w-4 mr-2" />
                        Learn to Play
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/blog" className="flex items-center cursor-pointer">
                        <Newspaper className="h-4 w-4 mr-2" />
                        Blog
                      </Link>
                    </DropdownMenuItem>
                    <GraphicalMenuItem />
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/profile" className="flex items-center cursor-pointer">
                        <Settings className="h-4 w-4 mr-2" />
                        Profile Settings
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/ai-settings" className="flex items-center cursor-pointer">
                        <Brain className="h-4 w-4 mr-2" />
                        AI Settings
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      onClick={handleLogout}
                      disabled={logoutMutation.isPending}
                      className="text-red-500 cursor-pointer"
                    >
                      {logoutMutation.isPending ? (
                        <div className="flex items-center">
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Logging out...
                        </div>
                      ) : (
                        <>
                          <LogOut className="h-4 w-4 mr-2" />
                          Logout
                        </>
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Link href="/auth">
                  <Button className="bg-amber-500 hover:bg-amber-600 text-white">
                    Get Started
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
      
      {mobileMenuOpen && (
        <div className="lg:hidden bg-primary-dark border-t border-white/10">
          <nav className="container mx-auto px-4 py-4 flex flex-col space-y-2">
            {user ? (
              <>
                {mainNavLinks.map((link) => {
                  const Icon = link.icon;
                  const showBadge = link.path === '/community' && pendingInvitationCount > 0;
                  return (
                    <Link key={link.path} href={link.path} onClick={link.path === '/dashboard' ? goHome : undefined}>
                      <Button
                        variant="ghost"
                        className={`w-full justify-between ${isActive(link.path)
                          ? 'bg-white/20 text-white'
                          : 'text-white/90 hover:text-white hover:bg-white/10'
                        }`}
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <span className="flex items-center">
                          <Icon className="h-4 w-4 mr-3" />
                          {link.name}
                        </span>
                        {showBadge && (
                          <Badge className="bg-red-500 text-white text-xs h-5 px-1.5">
                            {pendingInvitationCount} invite{pendingInvitationCount > 1 ? 's' : ''}
                          </Badge>
                        )}
                      </Button>
                    </Link>
                  );
                })}
                
                <div className="border-t border-white/10 mt-2 pt-2">
                  <div className="px-3 pb-1 text-xs uppercase tracking-wide text-white/50">Explore</div>
                  {exploreLinks.map((link) => {
                    const Icon = link.icon;
                    return (
                      <Link key={link.path} href={link.path}>
                        <Button
                          variant="ghost"
                          className={`w-full justify-start ${location === link.path ? 'bg-white/20 text-white' : 'text-white/90 hover:text-white hover:bg-white/10'}`}
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <Icon className="h-4 w-4 mr-3" />
                          {link.name}
                        </Button>
                      </Link>
                    );
                  })}
                </div>

                <div className="border-t border-white/10 my-2 pt-2">
                  <div className="flex items-center px-3 py-2 space-x-3">
                    {user.avatarUrl ? (
                      <img 
                        src={user.avatarUrl} 
                        alt={user.username}
                        className="w-8 h-8 rounded-full object-cover border border-amber-400"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-primary-light flex items-center justify-center text-white font-semibold uppercase border border-amber-400">
                        {user.username.charAt(0)}
                      </div>
                    )}
                    <span className="text-white font-medium">{user.username}</span>
                  </div>
                  <Link href="/profile">
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-white/90 hover:text-white hover:bg-white/10"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Settings className="h-4 w-4 mr-3" />
                      Profile Settings
                    </Button>
                  </Link>
                  <Link href="/ai-settings">
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-white/90 hover:text-white hover:bg-white/10"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Brain className="h-4 w-4 mr-3" />
                      AI Settings
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    className="w-full justify-start text-red-400 hover:text-red-300 hover:bg-white/10 mt-1"
                    onClick={() => {
                      handleLogout();
                      setMobileMenuOpen(false);
                    }}
                    disabled={logoutMutation.isPending}
                  >
                    <LogOut className="h-4 w-4 mr-3" />
                    {logoutMutation.isPending ? "Logging out..." : "Logout"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {publicLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link key={link.path} href={link.path}>
                      <Button
                        variant="ghost"
                        className="w-full justify-start text-white/90 hover:text-white hover:bg-white/10"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Icon className="h-4 w-4 mr-3" />
                        {link.name}
                      </Button>
                    </Link>
                  );
                })}
                <Link href="/auth">
                  <Button 
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white mt-2"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
