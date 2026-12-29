import { cn } from 'cn';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { usePermission } from '@/features/auth/auth-context';
import type { Capability } from '@/types/auth';

interface Section {
  to: string;
  label: string;
  /** Omitted: every signed-in user. */
  capability?: Capability;
}

const SECTIONS: readonly Section[] = [
  { to: '/settings/users', label: 'Users', capability: 'user.manage' },
  { to: '/settings/organization', label: 'Organization', capability: 'org.manage' },
  { to: '/settings/email-intake', label: 'Email intake', capability: 'email.manage' },
  { to: '/settings/profile', label: 'Profile' },
];

function SectionLink({ to, label }: Section) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap hover:bg-muted',
          isActive ? 'bg-muted text-foreground' : 'text-muted-foreground',
        )
      }
    >
      {label}
    </NavLink>
  );
}

function GatedSectionLink({ capability, ...section }: Section & { capability: Capability }) {
  return usePermission(capability) ? <SectionLink {...section} /> : null;
}

/** Settings screens share a sub-navigation: a left column from 1024 px, a row above it below. */
export function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="gap-6 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav
        aria-label="Settings sections"
        className="mb-4 flex gap-1 overflow-x-auto lg:mb-0 lg:flex-col"
      >
        {SECTIONS.map(({ capability, ...section }) =>
          capability ? (
            <GatedSectionLink key={section.to} capability={capability} {...section} />
          ) : (
            <SectionLink key={section.to} {...section} />
          ),
        )}
      </nav>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}
