'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Icon from './Icon';
import { Logo } from './ui';
import { useSession, roleLabel } from './SessionProvider';
import { HEADINGS } from '@/lib/programs';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/subjects', label: 'My Subjects', adminLabel: 'Subjects', icon: 'book', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/timetable', label: 'Timetable', icon: 'calendar', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/attendance', label: 'Attendance', icon: 'check', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/lesson-plans', label: 'Lesson Planner', icon: 'plan', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/assignments', label: 'Assignments', icon: 'clipboard', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/courses', label: 'Courses', icon: 'courses', roles: ['admin', 'teacher', 'student'] },
  { href: '/resources', label: 'Resources', icon: 'folder', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/reports', label: 'Progress Reports', icon: 'chart', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/messages', label: 'Messages & Doubts', icon: 'chat', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/announcements', label: 'Announcements', icon: 'megaphone', roles: ['admin', 'teacher', 'student', 'parent'] },
  { href: '/fees', label: 'Fees', icon: 'wallet', roles: ['admin', 'parent'] },
  { href: '/people', label: 'People', icon: 'users', roles: ['admin', 'teacher'] },
  { href: '/activity', label: 'Activity Logs', icon: 'activity', roles: ['admin', 'teacher'] },
  { href: '/classes', label: 'Classes & Subjects', icon: 'school', roles: ['admin'] },
  { href: '/settings', label: 'Settings', icon: 'cog', roles: ['admin', 'teacher', 'student', 'parent'] },
];

export default function Shell({ children }) {
  const { user } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const items = NAV.filter((n) => !user || n.roles.includes(user.role));

  // the four main headings — each person sees only the ones they are enrolled in / teach
  const [headings, setHeadings] = useState([]);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () =>
      fetch('/api/programs', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => alive && d?.ok && setHeadings(d.headings || []))
        .catch(() => {});
    load();
    window.addEventListener('programs:changed', load);
    return () => {
      alive = false;
      window.removeEventListener('programs:changed', load);
    };
  }, [user]);
  const headingItems = HEADINGS.filter((h) => headings.includes(h.key));

  // fee alerts badge for the office
  const [feeAlerts, setFeeAlerts] = useState(0);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    fetch('/api/alerts')
      .then((r) => r.json())
      .then((d) => setFeeAlerts(d?.ok ? d.count : 0))
      .catch(() => {});
  }, [user?.role, pathname]);

  // courses badge: recordings to review (staff) / new feedback (students)
  const [courseBadge, setCourseBadge] = useState(0);
  useEffect(() => {
    if (!user || !['admin', 'teacher', 'student'].includes(user.role)) return;
    let alive = true;
    const load = () =>
      document.visibilityState === 'visible' &&
      fetch('/api/courses/summary', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => alive && d?.ok && setCourseBadge(d.count || 0))
        .catch(() => {});
    load();
    const t = setInterval(load, 90 * 1000);
    window.addEventListener('courses:changed', load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('courses:changed', load);
    };
  }, [user, pathname]);

  // unread messages / open doubts badge
  const [msgBadge, setMsgBadge] = useState({ unread: 0, openDoubts: 0 });
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () =>
      document.visibilityState === 'visible' &&
      fetch('/api/messages/unread', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => alive && d?.ok && setMsgBadge({ unread: d.unread, openDoubts: d.openDoubts }))
        .catch(() => {});
    load();
    const t = setInterval(load, 45 * 1000);
    const onChange = () => load();
    window.addEventListener('messages:changed', onChange);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('messages:changed', onChange);
    };
  }, [user, pathname]);

  // active-time heartbeat: once a minute while the tab is open, visible and in use
  useEffect(() => {
    if (!user) return;
    let lastInput = Date.now();
    const touch = () => {
      lastInput = Date.now();
    };
    const events = ['mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastInput > 5 * 60 * 1000) return; // idle for 5+ minutes
      fetch('/api/activity/ping', { method: 'POST', keepalive: true }).catch(() => {});
    };
    ping();
    const t = setInterval(ping, 60 * 1000);
    return () => {
      clearInterval(t);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [user]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  function navLink(item) {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-gold text-maroon-900 font-semibold'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon name={item.icon} />
                {user?.role === 'admin' && item.adminLabel ? item.adminLabel : item.label}
                {item.href === '/courses' && courseBadge > 0 && (
                  <span
                    className="ml-auto rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-maroon-900"
                    title={user?.role === 'student' ? `${courseBadge} new feedback` : `${courseBadge} recordings or task files to check`}
                  >
                    {courseBadge}
                  </span>
                )}
                {item.href === '/messages' && msgBadge.unread > 0 && (
                  <span className="ml-auto rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white" title={`${msgBadge.unread} unread`}>
                    {msgBadge.unread}
                  </span>
                )}
                {item.href === '/fees' && feeAlerts > 0 && (
                  <span
                    className="ml-auto rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white"
                    title={`${feeAlerts} fee${feeAlerts === 1 ? '' : 's'} overdue or due this week`}
                  >
                    {feeAlerts}
                  </span>
                )}
              </Link>
            </li>
          );
  }

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="border-b border-white/10 px-5 pb-4 pt-5">
        <Logo className="h-14 w-auto" />
        <span className="mt-2 block text-[9px] font-semibold uppercase tracking-[0.2em] text-white/60">Learning Portal</span>
      </div>

      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {items.slice(0, 1).map((item) => navLink(item))}
        {headingItems.length > 0 && (
          <li className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">Programmes</li>
        )}
        {headingItems.map((h) => navLink({ href: `/programs/${h.key}`, label: h.label, icon: h.icon }))}
        {headingItems.length > 0 && <li className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">Learning</li>}
        {items.slice(1).map((item) => navLink(item))}
      </ul>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 rounded-lg bg-white/5 px-3 py-2.5">
          <p className="truncate text-sm font-semibold text-white">{user?.name || '—'}</p>
          <p className="text-[11px] uppercase tracking-wide text-gold">
            {roleLabel[user?.role] || ''}
            {user?.classRoom?.name ? ` · ${user.classRoom.name}` : ''}
          </p>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white"
        >
          <Icon name="logout" />
          Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-gradient-to-b from-maroon to-maroon-800 lg:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-maroon-950/60" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 bg-gradient-to-b from-maroon to-maroon-800 shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button
            onClick={() => setOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 text-slate-600"
            aria-label="Open menu"
          >
            <Icon name="menu" />
          </button>
          <Logo light={false} className="h-8 w-auto" />
          <Link href="/messages" className="relative ml-auto grid h-9 w-9 place-items-center rounded-lg border border-slate-300 text-slate-600" aria-label="Messages and doubts">
            <Icon name="chat" />
            {msgBadge.unread > 0 && (
              <span className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold leading-4 text-white">{msgBadge.unread}</span>
            )}
          </Link>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>

        <footer className="px-4 pb-6 text-center text-[11px] text-slate-400 sm:px-6 lg:px-8">
          Al Mihad Training Centre · Sharjah — Learn. Lead. Succeed.
        </footer>
      </div>
    </div>
  );
}
