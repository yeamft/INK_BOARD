import { createRootRoute, createRoute, createRouter, lazyRouteComponent, Outlet, redirect } from '@tanstack/react-router';
import { Toaster } from '@/components/layout/toaster';
import { WorkspaceLayout } from '@/features/dashboard/workspace-layout';
import { repository } from '@/services/repository';

const root = createRootRoute({ component: () => <><Outlet /><Toaster /></>, notFoundComponent: NotFound });

const pages = () => import('@/features/dashboard/pages');
const workspace = createRoute({ getParentRoute: () => root, id: 'workspace', component: WorkspaceLayout });
const home = createRoute({ getParentRoute: () => workspace, path: '/', component: lazyRouteComponent(pages, 'HomePage') });
const recent = createRoute({ getParentRoute: () => workspace, path: '/recent', component: lazyRouteComponent(pages, 'RecentPage') });
const boards = createRoute({ getParentRoute: () => workspace, path: '/boards', component: lazyRouteComponent(pages, 'BoardsPage') });
const shared = createRoute({ getParentRoute: () => workspace, path: '/shared', component: lazyRouteComponent(pages, 'SharedPage') });
const profile = createRoute({ getParentRoute: () => workspace, path: '/profile', component: lazyRouteComponent(() => import('@/features/account/profile-page'), 'ProfilePage') });
const favorites = createRoute({ getParentRoute: () => workspace, path: '/favorites', component: lazyRouteComponent(pages, 'FavoritesPage') });
const trash = createRoute({ getParentRoute: () => workspace, path: '/trash', component: lazyRouteComponent(pages, 'TrashPage') });
const folder = createRoute({ getParentRoute: () => workspace, path: '/folder/$folderId', component: lazyRouteComponent(pages, 'FolderPage') });
const templates = createRoute({ getParentRoute: () => workspace, path: '/templates', component: lazyRouteComponent(() => import('@/features/templates/templates-page'), 'TemplatesPage') });
const settings = createRoute({ getParentRoute: () => workspace, path: '/settings', component: lazyRouteComponent(() => import('@/features/dashboard/settings-page'), 'SettingsPage') });

const auth = () => import('@/features/account/auth-pages');
/** Where to go afterwards; only ever an address inside the app. */
const validateSearch = (search: Record<string, unknown>): { next?: string } =>
  (typeof search.next === 'string' && /^\/(?![/\\])/.test(search.next) ? { next: search.next } : {});
const signIn = createRoute({ getParentRoute: () => root, path: '/sign-in', validateSearch, component: lazyRouteComponent(auth, 'SignInPage') });
const signUp = createRoute({ getParentRoute: () => root, path: '/sign-up', validateSearch, component: lazyRouteComponent(auth, 'SignUpPage') });

/** Bookmarkable shortcut: creates a board and opens it. */
const create = createRoute({
  getParentRoute: () => root, path: '/new',
  preload: false,
  beforeLoad: async ({ preload }) => {
    if (preload) return;
    const { id } = await repository.createBoard({ name: 'Untitled board' });
    throw redirect({ to: '/board/$boardId', params: { boardId: id }, replace: true });
  },
});

const editor = createRoute({ getParentRoute: () => root, path: '/board/$boardId', component: lazyRouteComponent(() => import('./board-route'), 'BoardRoute') });

function NotFound() {
  return (
    <div className="grid h-full place-items-center text-center">
      <div>
        <h1 className="text-lg font-semibold">Page not found</h1>
        <a href="/" className="mt-2 inline-block text-primary-fg underline">Go to your boards</a>
      </div>
    </div>
  );
}

export const router = createRouter({
  routeTree: root.addChildren([workspace.addChildren([home, recent, boards, shared, favorites, profile, trash, folder, templates, settings]), signIn, signUp, create, editor]),
  defaultPendingMs: 400,
});

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}
