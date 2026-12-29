import { Link } from '@tanstack/react-router';
import { Check, CloudAlert, CloudOff, Download, House, Star, UserPlus, LoaderCircle, Menu as MenuIcon, Grid3x3, Moon, Sun, SunMoon } from 'lucide-react';
import { useState } from 'react';
import { FloatingPanel, PanelDivider } from '@/components/layout/floating-panel';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Menu, MenuCheckItem, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip } from '@/components/ui/tooltip';
import { useCloud } from '@/services/cloud/runtime';
import { account } from '@/services/repository';
import { useEditor } from '@/stores/editor-store';
import { usePreferences, type PanelId, type ThemePreference } from '@/stores/preferences-store';
import { allows, BACKGROUNDS, type Background } from '@/types/document';
import { formatShortcut } from '@/utils/platform';
import { action, isEnabled, runAction } from './actions';
import { useSession } from './session-context';
import { returnFocus } from './return-focus';

const BACKGROUND_LABELS: Record<Background, string> = { dots: 'Dotted grid', grid: 'Square grid', ruled: 'Ruled paper', isometric: 'Isometric grid', blank: 'Blank' };

export function TopBar() {
  const [canUndo, canRedo] = [useEditor((s) => s.canUndo), useEditor((s) => s.canRedo)];
  const canEdit = useEditor((s) => allows(s.role, 'editor'));
  const canShare = useEditor((s) => account !== null && allows(s.role, 'admin'));
  return (
    <>
      <FloatingPanel aria-label="Board" className="absolute top-3 left-2 z-10 max-w-[calc(100%-68px)] md:left-3">
        <MainMenu />
        <BoardName />
        <FavoriteButton />
        {canEdit ? (
          <>
            <PanelDivider />
            <ActionButton id="undo" enabled={canUndo} />
            <ActionButton id="redo" enabled={canRedo} />
            <PanelDivider className="hidden sm:block" />
            <SaveIndicator />
          </>
        ) : <><PanelDivider /><span className="px-2 text-xs text-muted">View only</span></>}
      </FloatingPanel>
      <div className="!pointer-events-none absolute top-3 right-2 z-10 flex items-center gap-2 md:right-3">
        {canEdit && <FloatingPanel aria-label="Panels" className="hidden sm:flex"><PanelButton panel="arrange" /><PanelButton panel="layers" /></FloatingPanel>}
        {canShare && <ShareButton />}
        <ExportButton />
      </div>
    </>
  );
}

export function ActionButton({ id, enabled = true, className }: { id: string; enabled?: boolean; className?: string }) {
  const session = useSession();
  const a = action(id);
  const Icon = a.icon;
  return (
    <Tooltip label={a.label} shortcut={a.keys && formatShortcut(a.keys[0])}>
      <Button size="sm" aria-label={a.label} disabled={!enabled} className={className} onClick={() => runAction(id, session)}><Icon size={16} /></Button>
    </Tooltip>
  );
}

function PanelButton({ panel }: { panel: PanelId }) {
  const session = useSession();
  const open = usePreferences((s) => s.panel === panel);
  const a = action(`panel.${panel}`);
  const Icon = a.icon;
  const label = panel === 'layers' ? 'Layers' : 'Arrange';
  return (
    <Tooltip label={label} shortcut={formatShortcut(a.keys![0])}>
      <Button size="sm" aria-label={label} aria-pressed={open} active={open} onClick={() => runAction(a.id, session)}><Icon size={16} /></Button>
    </Tooltip>
  );
}

function FavoriteButton() {
  const session = useSession();
  const favorite = useEditor((s) => s.favorite);
  const label = favorite ? 'Remove from favorites' : 'Add to favorites';
  return (
    <Tooltip label={label}>
      <Button size="sm" aria-label={label} aria-pressed={favorite} className="hidden sm:inline-flex" onClick={() => void session.toggleFavorite()}>
        <Star size={16} className={favorite ? 'fill-warning text-warning' : ''} />
      </Button>
    </Tooltip>
  );
}

function ShareButton() {
  const session = useSession();
  return (
    <Button variant="outline" size="md" className="pointer-events-auto hidden h-[42px] rounded-xl bg-surface px-3.5 shadow-float sm:inline-flex" aria-label="Share" onClick={() => runAction('share', session)}>
      <UserPlus size={16} /><span className="hidden lg:inline">Share</span>
    </Button>
  );
}

function ExportButton() {
  const session = useSession();
  const isEmpty = useEditor((s) => s.isEmpty);
  return (
    <Button variant="primary" size="md" className="pointer-events-auto h-[42px] rounded-xl px-3.5 shadow-float" disabled={isEmpty} aria-label="Export" onClick={() => runAction('export', session)}>
      <Download size={16} /><span className="hidden sm:inline">Export</span>
    </Button>
  );
}

export function ActionItem({ id }: { id: string }) {
  const session = useSession();
  const a = action(id);
  const Icon = a.icon;
  return (
    <MenuItem icon={<Icon />} shortcut={a.keys && formatShortcut(a.keys[0])} disabled={!isEnabled(a, session)} onSelect={() => runAction(id, session)}>
      {a.label}
    </MenuItem>
  );
}

function MainMenu() {
  const session = useSession();
  const background = useEditor((s) => s.background);
  const role = useEditor((s) => s.role);
  const canEdit = allows(role, 'editor');
  const { theme, snapToGrid, smartGuides, penOnly, handwritingToText, set } = usePreferences();
  return (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <Button size="md" aria-label="Main menu" className="h-8 gap-1.5 px-1.5"><Logo /><MenuIcon size={14} className="text-muted" /></Button>
      </MenuTrigger>
      <MenuContent align="start" onCloseAutoFocus={returnFocus(session.engine)}>
        <div className="px-2 pt-1.5 pb-2">
          <div className="font-semibold">InkFlow</div>
          <div className="text-xs text-muted">Write. Think. Create.</div>
        </div>
        <MenuItem asChild><Link to="/"><House /><span className="flex-1">All boards</span></Link></MenuItem>
        <MenuSeparator />
        {canEdit && <ActionItem id="open" />}
        {canEdit && <ActionItem id="image" />}
        <ActionItem id="favorite" />
        {canEdit && <ActionItem id="panel.arrange" />}
        {canEdit && <ActionItem id="panel.layers" />}
        {account && allows(role, 'admin') && <ActionItem id="share" />}
        {account && canEdit && <ActionItem id="history" />}
        <ActionItem id="export" />
        <MenuSeparator />
        {canEdit && <MenuSub label="Canvas background" icon={<Grid3x3 />}>
          <MenuRadioGroup value={background} onValueChange={(v) => session.setBackground(v as Background)}>
            {BACKGROUNDS.map((b) => <MenuRadioItem key={b} value={b}>{BACKGROUND_LABELS[b]}</MenuRadioItem>)}
          </MenuRadioGroup>
        </MenuSub>}
        <MenuSub label="Appearance" icon={<SunMoon />}>
          <MenuRadioGroup value={theme} onValueChange={(v) => set({ theme: v as ThemePreference })}>
            <MenuRadioItem value="light"><Sun /> Light</MenuRadioItem>
            <MenuRadioItem value="dark"><Moon /> Dark</MenuRadioItem>
            <MenuRadioItem value="system"><SunMoon /> Match system</MenuRadioItem>
          </MenuRadioGroup>
        </MenuSub>
        <MenuCheckItem checked={snapToGrid} onCheckedChange={(v) => set({ snapToGrid: v })}>Snap to grid</MenuCheckItem>
        <MenuCheckItem checked={smartGuides} onCheckedChange={(v) => set({ smartGuides: v })}>Smart guides</MenuCheckItem>
        <MenuCheckItem checked={penOnly} onCheckedChange={(v) => set({ penOnly: v })}>Only draw with stylus</MenuCheckItem>
        {canEdit && <MenuCheckItem checked={handwritingToText} onCheckedChange={(v) => set({ handwritingToText: v })}>Handwriting to text</MenuCheckItem>}
        <MenuSeparator />
        <ActionItem id="palette" />
        <ActionItem id="help" />
        {canEdit && <><MenuSeparator /><ActionItem id="clear" /></>}
      </MenuContent>
    </Menu>
  );
}

function BoardName() {
  const session = useSession();
  const name = useEditor((s) => s.boardName);
  const [draft, setDraft] = useState<string | null>(null);
  const readOnly = useEditor((s) => !allows(s.role, 'editor'));
  return (
    <input
      aria-label="Board name"
      readOnly={readOnly}
      value={draft ?? name}
      maxLength={120}
      onFocus={(e) => {
        setDraft(name);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== name) session.rename(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setDraft(name);
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.stopPropagation();
          const input = e.currentTarget;
          requestAnimationFrame(() => {
            input.blur();
            session.engine.focus();
          });
        }
      }}
      className="field-sizing-content h-8 max-w-56 min-w-12 shrink truncate rounded-lg bg-transparent px-2 font-medium hover:bg-hover focus:bg-hover focus:outline-none"
    />
  );
}

function SaveIndicator() {
  const local = useEditor((s) => s.saveStatus);
  const { state, pending, message } = useCloud();
  const ok = <Check size={14} className="text-success" />;
  const busy = <LoaderCircle size={14} className="animate-spin" />;
  const alert = <CloudAlert size={14} className="text-danger" />;
  const view = local === 'error' ? { icon: alert, text: 'Not saved', hint: 'This browser refused to store the board. Export it to keep a copy.' }
    : local === 'saving' ? { icon: busy, text: 'Saving', hint: 'Storing on this device' }
    : !account ? { icon: ok, text: 'Saved', hint: 'Stored on this device' }
    : state === 'offline' ? { icon: <CloudOff size={14} />, text: 'Offline', hint: 'Saved on this device. It will upload when you are back online.' }
    : state === 'signed-out' ? { icon: alert, text: 'Not synced', hint: 'Saved on this device. Sign in again to upload it.' }
    : state === 'error' ? { icon: alert, text: 'Not synced', hint: message ?? 'Saved on this device. The server could not store it; InkFlow keeps trying.' }
    : pending ? { icon: busy, text: 'Syncing', hint: 'Saved on this device, uploading to your account' }
    : { icon: ok, text: 'Saved', hint: 'Saved to your account' };
  return (
    <span role="status" data-status={local} data-sync={account ? (state === 'idle' && pending ? 'syncing' : state) : 'none'} title={view.hint}
      className="hidden w-[92px] items-center gap-1.5 px-1.5 text-xs whitespace-nowrap text-muted sm:flex">
      {view.icon}{view.text}
    </span>
  );
}
