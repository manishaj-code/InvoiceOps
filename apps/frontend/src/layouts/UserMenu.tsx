import { ChevronDown, Keyboard, LogOut, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth, useProfile } from '@/features/auth/auth-context';
import { roleLabel } from '@/utils/role-label';

export function UserMenu({ onShortcuts }: { onShortcuts: () => void }) {
  const { logout } = useAuth();
  const { user, role } = useProfile();
  const navigate = useNavigate();

  const signOut = async () => {
    await logout();
    // Drops the "return to" address so the next user starts at the dashboard.
    await navigate('/login', { replace: true, state: null });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="px-1.5" aria-label={`Account menu for ${user.name}`}>
          <Avatar name={user.name} seed={user.id} />
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 p-0">
        <div className="border-b bg-muted/50 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium">{user.name}</span>
            <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-info-soft px-2 text-xs font-medium text-info-ink">
              {roleLabel(role)}
            </span>
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{user.email}</div>
        </div>
        <div className="p-1">
          <DropdownMenuItem asChild>
            <Link to="/settings/profile">
              <User aria-hidden="true" />
              Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onShortcuts}>
            <Keyboard aria-hidden="true" />
            Keyboard shortcuts
            <kbd className="ml-auto rounded-sm border bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
              ?
            </kbd>
          </DropdownMenuItem>
        </div>
        <DropdownMenuSeparator className="my-0" />
        <div className="p-1">
          <DropdownMenuItem
            className="text-danger-ink focus:bg-danger-soft focus:text-danger-ink"
            onSelect={() => void signOut()}
          >
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
