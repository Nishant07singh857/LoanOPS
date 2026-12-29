'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Bell, Menu, Search, Settings, LogOut, ChevronDown, Wallet, Moon, Sun, Plus
} from 'lucide-react'
import { useSession, type Role } from '@/lib/session'
import { useTheme } from 'next-themes'

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Toggle } from '@/components/ui/toggle'

export interface PortalNavItem {
  href: string
  label: string
  icon: React.ReactNode
  badge?: number
  /** What the badge counts (e.g. "Pending applications") — rendered as the
   *  badge's title/aria-label so the number is never ambiguous. */
  badgeLabel?: string
}

export interface PortalNavGroup {
  label: string
  items: PortalNavItem[]
}

export interface PortalLayoutProps {
  role: Role
  groups: PortalNavGroup[]
  brand: { name: string; subtitle: string; accentClass: string }
  children: React.ReactNode
  notifications?: { count: number }
  navMode: 'sidebar' | 'topbottom'
  /**
   * Visual appearance. 'halo' is the owner-console redesign (pale canvas,
   * white shell, pill navigation, floating mobile pill nav) and is opted
   * into by the admin shell only — agent and candidate shells keep the
   * 'default' appearance exactly as before.
   */
  appearance?: 'default' | 'halo'
}

export function PortalLayout({ role, groups, brand, children, notifications, navMode, appearance = 'default' }: PortalLayoutProps) {
  const halo = appearance === 'halo'
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useSession()
  const { theme, setTheme } = useTheme()
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [mounted, setMounted] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState('')
  
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => setMounted(true), [])

  const useSidebar = navMode === 'sidebar'
  const initials = user?.name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U'

  const flatItems = groups.flatMap(g => g.items)
  const bottomItems = flatItems.slice(0, 5)

  const notificationsHref = role === 'CANDIDATE'
    ? '/portal/notifications'
    : role === 'AGENT'
      ? '/agent/notifications'
      : '/admin/notifications'

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    const base = role === 'AGENT' ? '/agent/candidates' : '/admin/candidates'
    router.push(q ? `${base}?q=${encodeURIComponent(q)}` : base)
  }

  return (
    <TooltipProvider>
      <div className={cn(
        "min-h-screen flex flex-col w-full overflow-x-hidden transition-colors duration-300",
        halo ? "bg-[#F4F4F6] dark:bg-background text-[#14231C] dark:text-foreground" : "bg-background"
      )}>
        {/* Top bar */}
        <header className={cn(
          "sticky top-0 z-30 transition-all duration-300",
          halo ? "bg-white dark:bg-card shadow-[0_1px_3px_rgba(20,35,28,0.06)]" : "bg-background border-b border-border shadow-sm"
        )}>
          <div className="flex items-center justify-between gap-2 h-16 px-4 sm:px-6 max-w-full">
            <div className="flex items-center gap-3">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(useSidebar ? 'lg:hidden' : 'md:hidden', 'min-h-[44px] min-w-[44px] interactive-scale hover:bg-muted/50 rounded-xl')}
                    aria-label="Open menu"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className={cn("w-[min(88vw,20rem)] p-0 flex flex-col", halo ? "bg-white dark:bg-card" : "glass")}>
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <SidebarContent
                    brandHeader
                    halo={halo}
                    groups={groups}
                    pathname={pathname}
                    onNavigate={() => setMobileOpen(false)}
                    brand={brand}
                    user={user}
                    onLogout={logout}
                  />
                </SheetContent>
              </Sheet>
              <button
                type="button"
                className="flex items-center gap-2.5 group cursor-pointer text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => router.push('/')}
                aria-label={`${brand.name} — go to home`}
              >
                <div className={cn(
                  'h-9 w-9 flex items-center justify-center transition-transform duration-300 group-hover:scale-105 group-active:scale-95 shrink-0',
                  halo ? 'rounded-[10px] bg-[#0A3D2C]' : 'rounded-xl shadow-glow border border-amber-300/20 ' + brand.accentClass
                )}>
                  <Wallet className={cn("h-5 w-5", halo ? "text-[#FAF7F0]" : "text-primary-foreground drop-shadow-md")} />
                </div>
                <div className="flex flex-col">
                  <p className="font-bold tracking-tight leading-none text-xs sm:text-sm max-w-[140px] sm:max-w-none truncate group-hover:text-primary transition-colors">{brand.name}</p>
                  <p className={cn(
                    "text-[9px] sm:text-[10px] font-medium uppercase tracking-wider mt-0.5 max-w-[140px] sm:max-w-none truncate",
                    halo ? "text-[#5F6B64] dark:text-muted-foreground" : "text-amber-600 dark:text-amber-400"
                  )}>{brand.subtitle}</p>
                </div>
              </button>
            </div>

            {/* Desktop Navigation for non-sidebar */}
            {!useSidebar && (
              <nav aria-label="Main navigation" className="hidden md:flex items-center gap-2 mx-2 lg:mx-4 overflow-x-auto no-scrollbar">
                {groups.map((group) => {
                  if (group.label === 'Main') {
                    return group.items.map((item) => {
                      const active = pathname === item.href || (item.href !== '/portal' && item.href !== '/agent' && pathname.startsWith(item.href + '/'))
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 whitespace-nowrap interactive-scale',
                            active
                              ? 'bg-primary text-primary-foreground shadow-glow font-semibold'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                          )}
                        >
                          <span className={cn("h-3.5 w-3.5 flex items-center justify-center transition-transform", active && "scale-110")}>{item.icon}</span>
                          <span>{item.label}</span>
                          {item.badge ? (
                            <Badge variant="secondary" title={item.badgeLabel} aria-label={item.badgeLabel ? `${item.badge} ${item.badgeLabel}` : undefined} className={cn('text-[10px] h-4 px-1 ml-1', active && 'bg-primary-foreground/20 text-primary-foreground')}>
                              {item.badge}
                            </Badge>
                          ) : null}
                        </Link>
                      )
                    })
                  }
                  return <NavDropdown key={group.label} group={group} pathname={pathname} onNavigate={() => {}} />
                })}
              </nav>
            )}

            {/* Owner portal desktop search bar */}
            {useSidebar && role !== 'CANDIDATE' && (
              <div className="flex-1 hidden md:flex items-center justify-end gap-4 ml-4 mr-2">
                <div className="text-sm font-medium whitespace-nowrap hidden lg:block text-muted-foreground transition-colors">
                  Welcome, <span className="text-foreground font-semibold">{user?.name?.split(' ')[0] || 'User'}</span>
                </div>
                <form onSubmit={handleSearchSubmit} className="relative w-full max-w-md group" role="search">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none group-focus-within:text-primary transition-colors" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search candidates, loans..."
                    aria-label="Search candidates and loans"
                    className={cn(
                      "w-full pl-9 pr-3 rounded-full border border-transparent text-base md:text-sm focus:outline-none transition-all duration-200",
                      halo
                        ? "h-10 bg-[#F1F1F3] dark:bg-muted/60 focus:ring-2 focus:ring-primary/25 focus:bg-white dark:focus:bg-background"
                        : "h-9 bg-muted/50 hover:border-border focus:ring-2 focus:ring-primary/20 focus:bg-background shadow-sm"
                    )}
                  />
                </form>
              </div>
            )}

            <div className="flex items-center gap-1.5 sm:gap-2">
              {halo && (
                <Link
                  href="/admin/create-loan"
                  className="hidden md:inline-flex items-center gap-1.5 h-9 px-4 mr-1 rounded-full bg-[#0A3D2C] text-[#FAF7F0] text-[13px] font-semibold hover:bg-[#0d4a36] transition-colors"
                >
                  <Plus className="h-4 w-4" /> New loan
                </Link>
              )}
              {mounted && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Toggle
                      size="sm"
                      pressed={theme === 'dark'}
                      onPressedChange={(pressed) => setTheme(pressed ? 'dark' : 'light')}
                      className="inline-flex rounded-xl data-[state=on]:bg-primary/10 data-[state=on]:text-primary border border-transparent hover:border-border hover:bg-muted transition-all duration-200 interactive-scale"
                      aria-label="Toggle theme"
                    >
                      {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400 drop-shadow-sm" /> : <Moon className="h-4 w-4 text-primary" />}
                    </Toggle>
                  </TooltipTrigger>
                  <TooltipContent className="glass font-medium rounded-lg text-xs">
                    <p>Switch to {theme === 'dark' ? 'light' : 'dark'} mode</p>
                  </TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => router.push(notificationsHref)}
                    className="relative min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9 rounded-xl hover:bg-muted transition-all interactive-scale"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {notifications?.count ? (
                      <span className="absolute top-1.5 right-1.5 sm:top-1 sm:right-1 h-2 w-2 rounded-full bg-destructive ring-2 ring-background animate-pulse" />
                    ) : null}
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="glass font-medium rounded-lg text-xs">
                  <p>{notifications?.count ? `${notifications.count} new notifications` : 'No new notifications'}</p>
                </TooltipContent>
              </Tooltip>
              <UserMenu user={user} initials={initials} onLogout={logout} halo={halo} />
            </div>
          </div>
          {/* Halo (owner) mobile search — the same candidates/loans search
              the desktop bar runs, presented as a full-width pill under
              the header row on small screens. */}
          {halo && useSidebar && role !== 'CANDIDATE' && (
            <form onSubmit={handleSearchSubmit} className="md:hidden px-4 pb-3" role="search">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search candidates, loans..."
                  aria-label="Search candidates and loans"
                  className="w-full h-10 pl-9 pr-3 rounded-full bg-[#F1F1F3] dark:bg-muted/60 border border-transparent text-base focus:outline-none focus:ring-2 focus:ring-primary/25 focus:bg-white dark:focus:bg-background transition-all duration-200"
                />
              </div>
            </form>
          )}
        </header>

      {/* Body */}
      <div className="flex flex-1">
        {useSidebar && (
          <aside className={cn(
            "hidden lg:flex flex-col w-64 xl:w-72 sticky top-16 self-start h-[calc(100vh-4rem)] overflow-hidden transition-all duration-300",
            halo ? "bg-white dark:bg-card shadow-[1px_0_3px_rgba(20,35,28,0.04)]" : "border-r border-border bg-sidebar"
          )}>
            <SidebarContent
              halo={halo}
              groups={groups}
              pathname={pathname}
              onNavigate={() => {}}
              brand={brand}
              user={user}
              onLogout={logout}
            />
          </aside>
        )}

        <main className={cn(
          "flex-1 min-w-0 w-full overflow-x-hidden transition-all duration-300",
          useSidebar ? "pb-24 lg:pb-6" : "pb-24 md:pb-6"
        )}>
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 w-full animate-in fade-in duration-500">
            {children}
          </div>
        </main>
      </div>

      {/* Bottom navigation */}
      {!useSidebar && (
        <BottomNav items={bottomItems} pathname={pathname} className="md:hidden" halo={halo} />
      )}
      {useSidebar && (
        <BottomNav items={bottomItems} pathname={pathname} className="lg:hidden" halo={halo} />
      )}
      </div>
    </TooltipProvider>
  )
}


function SidebarContent({
  groups, pathname, onNavigate, brand, user, onLogout, className, brandHeader = false, halo = false
}: {
  groups: PortalNavGroup[]
  pathname: string
  onNavigate: () => void
  brand: PortalLayoutProps['brand']
  user: any
  onLogout: () => void
  className?: string
  brandHeader?: boolean
  halo?: boolean
}) {
  return (
    <div className={cn("flex flex-col h-full min-h-0", className)}>
      {brandHeader && (
        <div className={cn("flex items-center gap-2.5 px-4 pt-4 pb-3 shrink-0", halo ? "" : "border-b border-sidebar-border/60")}>
          <div className={cn(
            'h-9 w-9 flex items-center justify-center shrink-0',
            halo ? 'rounded-[10px] bg-[#0A3D2C]' : 'rounded-xl shadow-glow border border-amber-300/20 ' + brand.accentClass
          )}>
            <Wallet className={cn("h-5 w-5", halo ? "text-[#FAF7F0]" : "text-primary-foreground drop-shadow-md")} />
          </div>
          <div className="flex flex-col min-w-0">
            <p className="font-bold tracking-tight leading-none text-sm truncate">{brand.name}</p>
            <p className={cn(
              "text-[10px] font-medium uppercase tracking-wider mt-0.5 truncate",
              halo ? "text-[#5F6B64] dark:text-muted-foreground" : "text-amber-600 dark:text-amber-400"
            )}>{brand.subtitle}</p>
          </div>
        </div>
      )}
      {/* data-lenis-prevent: Lenis (desktop smooth scroll) must never
          intercept wheel/touch gestures that start in the nav — it scrolls
          natively and chains to the page at its ends. This one nav element
          serves both the desktop sidebar and the mobile drawer. */}
      <nav aria-label="Sidebar navigation" data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto sidebar-scroll py-1.5 px-2 space-y-1.5 pb-3">
        {groups.map((group) => (
          <div key={group.label}>
            <p className={cn(
              "mb-0.5 font-semibold uppercase",
              halo ? "px-3.5 text-[10.5px] font-bold tracking-[0.09em] text-[#5F6B64] dark:text-muted-foreground" : "px-3 text-[10px] text-muted-foreground tracking-wider"
            )}>{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || (item.href !== '/admin' && item.href !== '/agent' && item.href !== '/portal' && pathname.startsWith(item.href + '/'))
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 text-sm font-medium transition-all',
                      halo ? 'rounded-full px-3.5 py-1 min-h-[40px]' : 'rounded-xl px-3 py-1 min-h-[36px]',
                      active
                        ? 'bg-primary text-primary-foreground font-semibold'
                        : halo
                          ? 'text-[#3D4A43] dark:text-sidebar-foreground hover:bg-[#F1F1F3] hover:text-[#14231C] dark:hover:bg-sidebar-accent dark:hover:text-sidebar-accent-foreground'
                          : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                    )}
                  >
                    <span className="flex-shrink-0 h-4 w-4 flex items-center justify-center">{item.icon}</span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge ? (
                      halo ? (
                        <span title={item.badgeLabel} aria-label={item.badgeLabel ? `${item.badge} ${item.badgeLabel}` : undefined} className={cn(
                          'ml-auto inline-flex items-center rounded-full h-5 px-2 text-[11px] font-bold flex-shrink-0',
                          active ? 'bg-white/20 text-[#FAF7F0]' : 'bg-[#E7F7EE] text-[#157347] dark:bg-emerald-400/15 dark:text-emerald-300'
                        )}>
                          {item.badge}
                        </span>
                      ) : (
                        <Badge variant="secondary" title={item.badgeLabel} aria-label={item.badgeLabel ? `${item.badge} ${item.badgeLabel}` : undefined} className={cn('ml-auto text-[10px] h-4 px-1 flex-shrink-0', active && 'bg-primary-foreground/20 text-primary-foreground')}>
                          {item.badge}
                        </Badge>
                      )
                    ) : null}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={cn("shrink-0", halo ? "p-2.5" : "p-2 border-t border-sidebar-border/60")}>
        <div className={cn(
          "flex items-center gap-2 p-2",
          halo ? "rounded-2xl bg-[#F4F4F6] dark:bg-sidebar-accent/50" : "rounded-xl bg-sidebar-accent/50 border border-border/40"
        )}>
          <Avatar className={cn("h-8 w-8", halo ? "" : "border border-amber-300/30")}>
            <AvatarFallback className={cn(
              "text-[10px] font-semibold",
              halo ? "bg-[#0A3D2C] text-[#FAF7F0] font-bold" : "bg-gradient-fintech text-primary-foreground"
            )}>
              {user?.name?.split(' ').map((p: string) => p[0]).join('').slice(0, 2).toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium truncate">{user?.name}</p>
            <p className="text-[10px] text-muted-foreground truncate">{user?.email}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onLogout} className="h-8 w-8 hover:bg-destructive/10 hover:text-destructive-text" aria-label="Sign out">
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

function BottomNav({ items, pathname, className, halo = false }: { items: PortalNavItem[]; pathname: string; className?: string; halo?: boolean }) {
  if (halo) {
    // Halo (owner) mobile nav: a floating deep-green pill. It carries the
    // same first-five destinations the full-width bar carried — every
    // other section stays reachable through the header drawer, exactly
    // as before — with the active destination expanded into an ivory
    // pill with its label, per the approved phone mockup.
    return (
      <nav aria-label="Bottom navigation" className={cn('fixed bottom-4 inset-x-0 z-30 flex justify-center px-4 pointer-events-none', className)}>
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-[#0A3D2C] p-1.5 shadow-[0_12px_28px_rgba(10,61,44,0.35)] max-w-full overflow-x-auto no-scrollbar">
          {items.map((item) => {
            const active = pathname === item.href || (item.href !== '/admin' && item.href !== '/portal' && item.href !== '/agent' && pathname.startsWith(item.href + '/'))
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                className={cn(
                  'relative flex items-center justify-center gap-1.5 rounded-full min-h-[40px] transition-colors whitespace-nowrap',
                  active ? 'bg-[#FAF7F0] text-[#0A3D2C] px-3.5 py-2 text-xs font-bold' : 'text-[#FAF7F0]/65 px-3 py-2'
                )}
              >
                <span className="h-5 w-5 flex items-center justify-center">{item.icon}</span>
                {active && <span>{item.label}</span>}
                {item.badge ? (
                  <span className={cn('absolute h-1.5 w-1.5 rounded-full bg-amber-400', active ? 'top-1.5 right-2' : 'top-1 right-1')} />
                ) : null}
              </Link>
            )
          })}
        </div>
      </nav>
    )
  }
  return (
    <nav aria-label="Bottom navigation" className={cn('fixed bottom-0 inset-x-0 z-30 bg-background border-t border-border pb-safe', className)}>
      <div className="grid gap-1 px-2 pt-2" style={{ gridTemplateColumns: `repeat(${items.length || 5}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = pathname === item.href || (item.href !== '/admin' && item.href !== '/portal' && item.href !== '/agent' && pathname.startsWith(item.href + '/'))
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-medium transition-colors min-h-[44px]',
                active ? 'text-primary font-semibold' : 'text-muted-foreground'
              )}
            >
              <span className={cn('h-5 w-5 flex items-center justify-center', active && 'scale-110 text-amber-500 dark:text-amber-400 transition-transform')}>
                {item.icon}
              </span>
              <span className="truncate max-w-full px-0.5">{item.label}</span>
              {item.badge ? (
                <span className="absolute top-1 right-1/4 h-1.5 w-1.5 rounded-full bg-destructive" />
              ) : null}
              {active && (
                <span
                  className="absolute -top-2 h-1 w-8 rounded-full bg-gradient-gold shadow-gold"
                />
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function UserMenu({ user, initials, onLogout, halo = false }: { user: any; initials: string; onLogout: () => void; halo?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    // Close on Escape as well as outside click — the menu previously
    // ignored Escape entirely (live-audit finding G.2).
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', keyHandler)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', keyHandler)
    }
  }, [])

  const onProfile = () => {
    setOpen(false)
    if (user?.role === 'CANDIDATE') router.push('/portal/profile')
    else if (user?.role === 'AGENT') router.push('/agent/profile')
    else router.push('/admin/profile')
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-label="User menu"
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 p-1 pr-2 min-h-[44px] sm:min-h-0 rounded-xl hover:bg-muted transition-colors"
      >
        <Avatar className="h-8 w-8">
          <AvatarFallback className={cn(
            "text-xs font-semibold",
            halo ? "bg-[#0A3D2C] text-[#FAF7F0] font-bold" : "bg-primary/10 text-primary"
          )}>{initials}</AvatarFallback>
        </Avatar>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
      </button>
      {open && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-border bg-popover shadow-glow overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150"
          >
            <div className="p-3 border-b border-border">
              <p className="text-sm font-semibold truncate">{user?.name}</p>
              <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
              <Badge variant="secondary" className="mt-2 text-[10px]">{user?.role}</Badge>
            </div>
            <div className="p-1">
              {/* Every role has a real profile page (owner/agent profile
                  pages added with the live-audit fixes; the menu previously
                  hid this item for them or routed to unrelated pages). */}
              <button role="menuitem" onClick={onProfile} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-muted transition-colors">
                <Settings className="h-4 w-4" /> Profile
              </button>
              <button
                role="menuitem"
                onClick={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); setOpen(false) }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-muted transition-colors"
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-primary" />}
                  Theme
                </span>
                <span className="text-xs text-muted-foreground capitalize">{theme}</span>
              </button>
              <Separator className="my-1" />
              <button role="menuitem" onClick={() => { setOpen(false); onLogout() }} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-muted text-destructive-text transition-colors">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </div>
        )}
    </div>
  )
}

function NavDropdown({ group, pathname, onNavigate }: { group: PortalNavGroup; pathname: string; onNavigate: () => void }) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', keyHandler)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', keyHandler)
    }
  }, [])
  
  const isActive = group.items.some(item => pathname === item.href || (item.href !== '/portal' && item.href !== '/agent' && pathname.startsWith(item.href + '/')))

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap',
          isActive
            ? 'bg-primary/10 text-primary font-semibold border-b-2 border-amber-400'
            : 'text-muted-foreground hover:text-foreground hover:bg-accent/40'
        )}
      >
        {group.label}
        <ChevronDown className="h-3.5 w-3.5 opacity-50" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-2 w-48 rounded-xl border border-border bg-popover shadow-glow overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150 p-1">
          {group.items.map(item => {
            const itemActive = pathname === item.href || (item.href !== '/portal' && item.href !== '/agent' && pathname.startsWith(item.href + '/'))
            return (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                aria-current={itemActive ? 'page' : undefined}
                onClick={() => { setOpen(false); onNavigate(); }}
                className={cn(
                  'flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors',
                  itemActive ? 'bg-primary/10 text-primary font-semibold' : 'hover:bg-muted text-muted-foreground'
                )}
              >
                <span className="h-4 w-4">{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {item.badge && <Badge variant="secondary" title={item.badgeLabel} aria-label={item.badgeLabel ? `${item.badge} ${item.badgeLabel}` : undefined} className="text-[10px] h-4 px-1">{item.badge}</Badge>}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
