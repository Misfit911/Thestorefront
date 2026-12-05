'use client'

import {
  Bot,
  Boxes,
  LayoutDashboard,
  Menu,
  Package,
  PanelLeft,
  Send,
  Settings,
  Share2,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { IconButton } from '@/components/studio/primitives'
import { Drawer } from '@/components/studio/feedback'
import { BUSINESS } from '@/lib/studio/catalogue'
import { useStudioStore } from '@/lib/studio/store'
import type { Role } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

type NavItem = { href: string; label: string; icon: LucideIcon }

const NAV_ITEMS: NavItem[] = [
  { href: '/studio/overview', label: 'Overview', icon: LayoutDashboard },
  { href: '/studio/product-studio', label: 'Product Studio', icon: Sparkles },
  { href: '/studio/products', label: 'Products', icon: Package },
  { href: '/studio/inventory', label: 'Inventory', icon: Boxes },
  { href: '/studio/publishing', label: 'Publishing', icon: Send },
  { href: '/studio/social-channels', label: 'Social Channels', icon: Share2 },
  { href: '/studio/ai-activity', label: 'AI Activity', icon: Bot },
  { href: '/studio/settings', label: 'Settings', icon: Settings },
]

const ROLES: Role[] = ['Administrator', 'Manager', 'Product editor', 'Inventory manager']

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const pathname = usePathname()

  return (
    <div className="flex min-h-dvh bg-background">
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh flex-col border-r bg-card transition-[width] duration-200 md:flex',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className={cn('flex h-14 items-center gap-2 border-b px-4', collapsed && 'justify-center px-0')}>
          <BrandMark />
          {!collapsed && <span className="truncate text-sm font-semibold">Commerce Studio</span>}
        </div>
        <NavList pathname={pathname} collapsed={collapsed} className="flex-1" />
        <div className={cn('border-t p-2', collapsed && 'flex justify-center')}>
          <IconButton
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((value) => !value)}
          >
            <PanelLeft aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur md:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent md:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{BUSINESS.name}</p>
          <RoleSwitcher />
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>

      <Drawer
        open={mobileOpen}
        onOpenChange={setMobileOpen}
        title="Commerce Studio"
        side="left"
      >
        <NavList pathname={pathname} onNavigate={() => setMobileOpen(false)} />
      </Drawer>
    </div>
  )
}

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
    >
      CS
    </span>
  )
}

function NavList({
  pathname,
  collapsed = false,
  onNavigate,
  className,
}: {
  pathname: string
  collapsed?: boolean
  onNavigate?: () => void
  className?: string
}) {
  return (
    <nav aria-label="Primary" className={cn('flex flex-col gap-0.5 p-2', className)}>
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            aria-label={collapsed ? item.label : undefined}
            title={collapsed ? item.label : undefined}
            className={cn(
              'flex h-9 items-center gap-3 rounded-md px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
              active && 'bg-accent text-foreground',
              collapsed && 'justify-center px-0',
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        )
      })}
    </nav>
  )
}

function RoleSwitcher() {
  const { state, update } = useStudioStore()

  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="hidden sm:inline">Viewing as</span>
      <select
        value={state.role}
        onChange={(event) => {
          const role = event.target.value as Role
          update((current) => ({ ...current, role }))
        }}
        className="h-8 rounded-md border bg-card px-2 text-sm text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {role}
          </option>
        ))}
      </select>
    </label>
  )
}
