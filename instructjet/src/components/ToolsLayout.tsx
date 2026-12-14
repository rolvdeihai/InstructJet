// src/components/ToolsLayout.tsx
// Shared app sidebar: Dashboard, creator tools (Create, My Guides, Work Submissions, Sell),
// the Business Support Program sections for members, Explore, Settings and Admin.
'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { resolveSection, sectionHref, SUPPORT_PATH, SUPPORT_SECTIONS, type SupportSection } from '@/lib/program/support-sections';
import {
  Squares2X2Icon,
  PlusCircleIcon,
  DocumentTextIcon,
  PhotoIcon,
  ShoppingCartIcon,
  GlobeAltIcon,
  Cog6ToothIcon,
  AcademicCapIcon,
  ShieldCheckIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  FlagIcon,
  BuildingStorefrontIcon,
  UserGroupIcon,
  BanknotesIcon,
  ChatBubbleLeftRightIcon,
  EnvelopeIcon,
} from '@heroicons/react/24/outline';

// `section`: a /business-support tab; active when that tab is open
type NavItem = { href: string; label: string; icon: typeof Squares2X2Icon; section?: SupportSection };
// `mobile`: shown instead of `items` in the narrow horizontal switcher
type NavGroup = { label: string | null; items: NavItem[]; mobile?: NavItem[] };

const SECTION_ICONS: Record<SupportSection, typeof Squares2X2Icon> = {
  start: FlagIcon,
  profile: BuildingStorefrontIcon,
  helpers: UserGroupIcon,
  investment: BanknotesIcon,
  ask: ChatBubbleLeftRightIcon,
  emails: EnvelopeIcon,
  capstone: AcademicCapIcon,
};

const COLLAPSED_KEY = 'instructjet_tools_sidebar_collapsed';

// Program membership is checked once per page load and shared between pages.
let programMemberCache: boolean | null = null;

function useCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSED_KEY) === '1');
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1');
      return !c;
    });
  };
  return [collapsed, toggle] as const;
}

function useProgramMember(enabled: boolean) {
  const [member, setMember] = useState(programMemberCache ?? false);
  useEffect(() => {
    if (!enabled || programMemberCache !== null) return;
    fetch('/api/program/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        programMemberCache = !!d?.participant;
        setMember(programMemberCache);
      })
      .catch(() => {});
  }, [enabled]);
  return member;
}

function useNavGroups(): NavGroup[] {
  const { user } = useAuth();
  const inProgram = useProgramMember(!!user);
  return [
    { label: null, items: [{ href: '/dashboard', label: 'Dashboard', icon: Squares2X2Icon }] },
    {
      label: 'Creator tools',
      items: [
        { href: '/create', label: 'Create Guide', icon: PlusCircleIcon },
        { href: '/guides', label: 'My Guides', icon: DocumentTextIcon },
        { href: '/submissions', label: 'Work Submissions', icon: PhotoIcon },
        { href: '/sell', label: 'Sell a Guide', icon: ShoppingCartIcon },
      ],
    },
    ...(inProgram
      ? [
          {
            label: 'Business Support',
            items: SUPPORT_SECTIONS.map((s) => ({ href: sectionHref(s.id), label: s.label, icon: SECTION_ICONS[s.id], section: s.id })),
            mobile: [{ href: SUPPORT_PATH, label: 'Business Support', icon: AcademicCapIcon }],
          },
        ]
      : []),
    {
      label: 'More',
      items: [
        { href: '/explore', label: 'Explore', icon: GlobeAltIcon },
        { href: '/settings', label: 'Settings', icon: Cog6ToothIcon },
        ...(user?.role === 'admin' ? [{ href: '/admin', label: 'Admin', icon: ShieldCheckIcon }] : []),
      ],
    },
  ];
}

/** The open /business-support tab (reads the query string, so render inside <Suspense>). */
function useOpenSection() {
  const params = useSearchParams();
  return resolveSection(params.get('tab'));
}

function NavLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const { href, label, icon: Icon } = item;
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
        collapsed ? 'justify-center' : ''
      } ${active ? 'bg-primary-50 text-primary-700' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
    >
      <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-primary-600' : 'text-gray-400 group-hover:text-gray-600'}`} />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}

function SectionLinks({ items, collapsed, onSupportPage }: { items: NavItem[]; collapsed: boolean; onSupportPage: boolean }) {
  const open = useOpenSection();
  return (
    <>
      {items.map((item) => (
        <NavLink key={item.href} item={item} collapsed={collapsed} active={onSupportPage && item.section === open} />
      ))}
    </>
  );
}

/**
 * Wraps an app page below the fixed Navbar (h-16).
 * fullHeight: the page fills the viewport and scrolls internally (Create).
 */
export default function ToolsLayout({ children, fullHeight = false }: { children: React.ReactNode; fullHeight?: boolean }) {
  const pathname = usePathname();
  const [collapsed, toggle] = useCollapsed();
  const groups = useNavGroups();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const onSupportPage = pathname === SUPPORT_PATH;

  return (
    <div className={`flex flex-col md:flex-row pt-16 bg-gray-50 ${fullHeight ? 'h-screen' : 'min-h-screen'}`}>
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col border-r border-gray-200 bg-white transition-[width] duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        } ${fullHeight ? 'h-full' : 'sticky top-16 h-[calc(100vh-4rem)]'}`}
      >
        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pt-5 pb-3">
          {groups.map((group, gi) => {
            const sectioned = group.items.some((i) => i.section);
            return (
              <div key={gi} className="flex flex-col gap-1">
                {group.label &&
                  (collapsed ? (
                    <div className="mx-2 mb-1 h-px bg-gray-100" />
                  ) : (
                    <p className="mb-1 px-2.5 text-xs font-semibold uppercase tracking-wider text-gray-400">{group.label}</p>
                  ))}
                {sectioned ? (
                  <Suspense
                    fallback={group.items.map((item) => (
                      <NavLink key={item.href} item={item} collapsed={collapsed} active={false} />
                    ))}
                  >
                    <SectionLinks items={group.items} collapsed={collapsed} onSupportPage={onSupportPage} />
                  </Suspense>
                ) : (
                  group.items.map((item) => <NavLink key={item.href} item={item} collapsed={collapsed} active={isActive(item.href)} />)
                )}
              </div>
            );
          })}
        </nav>
        <div className={`flex border-t border-gray-100 p-3 ${collapsed ? 'justify-center' : 'justify-end'}`}>
          <button
            onClick={toggle}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronDoubleRightIcon className="h-4 w-4" /> : <ChevronDoubleLeftIcon className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile: horizontal switcher (Business Support shows its own section menu on the page) */}
      <nav className="md:hidden sticky top-16 z-30 flex shrink-0 gap-1 overflow-x-auto border-b border-gray-200 bg-white px-3 py-2">
        {groups.flatMap((g) => g.mobile || g.items).map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
                active ? 'bg-primary-50 text-primary-700' : 'text-gray-600'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className={`flex min-w-0 flex-1 flex-col ${fullHeight ? 'min-h-0 overflow-hidden' : ''}`}>{children}</div>
    </div>
  );
}
