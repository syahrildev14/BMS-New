import AppLogoIcon from '@/components/app-logo-icon';
import { useAppearance } from '@/hooks/use-appearance';
import { InstallAppButton } from '@/shared/components/InstallAppButton';
import { UserAvatar } from '@/shared/components/ui/avatar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/components/ui/collapsible';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip';
import { menuConfig, type MenuItem } from '@/shared/constants/menu.config';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { confirmBackup, confirmLogout, errorAlert, successAlert } from '@/shared/lib/alerts';
import { applyThemeColor } from '@/shared/lib/color';
import { cn } from '@/shared/lib/utils';
import type { AppUser } from '@/shared/types/prd.type';
import { Link, router, usePage } from '@inertiajs/react';
import {
    ChevronDown,
    ChevronRight,
    DatabaseBackup,
    Loader2,
    LogOut,
    Menu,
    Moon,
    PanelLeftClose,
    PanelLeftOpen,
    Settings,
    Sun,
    X,
} from 'lucide-react'; //icons
import { useEffect, useState } from 'react';

const SIDEBAR_COLLAPSED_KEY = 'bms-sidebar-collapsed';

interface AppLayoutProps {
    children: React.ReactNode;
}

interface FlashProps {
    flash?: { success?: string | null; error?: string | null };
    auth?: { user?: AppUser | null; permissions?: string[] };
    appearance?: { color: string; foreground: string };
    [key: string]: unknown;
}

/** Path tanpa query string / hash, supaya `/admin/items?page=2` tetap dianggap halaman Barang. */
const pathOf = (url: string) => url.split(/[?#]/)[0];
const matches = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/**
 * Cari menu aktif (grup + anak) untuk sidebar & judul header.
 * Memakai href terpanjang yang cocok agar rute bersarang tidak salah grup.
 */
function findActive(menu: MenuItem[], path: string) {
    let best: { group: MenuItem; childLabel?: string; length: number } | null = null;
    for (const item of menu) {
        if (item.href && matches(path, item.href) && (!best || item.href.length > best.length)) {
            best = { group: item, length: item.href.length };
        }
        for (const child of item.children ?? []) {
            if (matches(path, child.href) && (!best || child.href.length > best.length)) {
                best = { group: item, childLabel: child.label, length: child.href.length };
            }
        }
    }
    return best;
}

const greeting = () => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
};

const navItemBase =
    'group/nav relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800/70 dark:hover:text-gray-100';
const navItemActive = 'bg-primary/10 text-primary-text hover:bg-primary/10 hover:text-primary-text dark:bg-primary/20 dark:hover:bg-primary/20';

/**
 * Shell utama ERP: Sidebar (kiri, drawer di mobile + collapse-to-icon di desktop) + Navbar (atas).
 * Semua Page (features/*) dibungkus layout ini dari pages/ entry, bukan di-render langsung.
 */
export function AppLayout({ children }: AppLayoutProps) {
    const { url, props } = usePage<FlashProps>();
    const path = pathOf(url);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [backingUp, setBackingUp] = useState(false);
    const [collapsed, setCollapsed] = useState(() => {
        if (typeof window === 'undefined') return false;
        return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    });
    const isDesktop = useMediaQuery('(min-width: 1024px)');
    /** Icon-only rail is a desktop affordance — on mobile the drawer always shows full labels regardless of the persisted preference. */
    const showCollapsedUI = collapsed && isDesktop;

    const { appearance, updateAppearance } = useAppearance();
    const isDark =
        appearance === 'dark' ||
        (appearance === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const toggleDarkMode = () => updateAppearance(isDark ? 'light' : 'dark');

    useEffect(() => {
        if (props.flash?.success) successAlert(props.flash.success);
        if (props.flash?.error) errorAlert(props.flash.error);
    }, [props.flash]);

    // Inertia visits don't reload <head>; this also drops an unsaved preview when leaving Admin > Tampilan.
    const themeColor = props.appearance?.color;
    const themeForeground = props.appearance?.foreground;
    useEffect(() => {
        if (themeColor && themeForeground) applyThemeColor(themeColor, themeForeground);
    }, [url, themeColor, themeForeground]);

    const permissions = props.auth?.permissions ?? [];
    const can = (permission?: string) => !permission || permissions.includes(permission);

    const visibleMenu = menuConfig
        .map((item) => ({
            ...item,
            children: item.children?.filter((child) => can(child.permission)),
        }))
        .filter((item) => can(item.permission) && (!item.children || item.children.length > 0));

    const active = findActive(visibleMenu, path);
    const activeGroupLabel = active?.group.label ?? null;

    // Accordion: satu grup terbuka; grup halaman aktif otomatis dibuka saat berpindah halaman,
    // tetapi tetap bisa ditutup manual.
    const [openGroup, setOpenGroup] = useState<string | null>(activeGroupLabel);
    useEffect(() => {
        setOpenGroup(activeGroupLabel);
        setSidebarOpen(false);
    }, [path, activeGroupLabel]);

    const toggleCollapsed = () => {
        setCollapsed((prev) => {
            const next = !prev;
            window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
            return next;
        });
    };

    const handleLogout = async () => {
        const confirmed = await confirmLogout();
        if (confirmed) router.post(route('logout'));
    };

    const handleBackup = async () => {
        const confirmed = await confirmBackup();
        if (!confirmed) return;

        setBackingUp(true);
        try {
            const xsrfToken = decodeURIComponent(document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1] ?? '');
            const response = await fetch(route('admin.backups.export'), {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'X-XSRF-TOKEN': xsrfToken },
            });

            if (!response.ok) throw new Error('Backup request failed');

            const disposition = response.headers.get('Content-Disposition') ?? '';
            const filename = disposition.match(/filename="?([^";]+)"?/)?.[1] ?? 'backup';
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = filename;
            link.click();
            URL.revokeObjectURL(blobUrl);

            successAlert('Backup berhasil dibuat dan diunduh.');
        } catch {
            errorAlert('Gagal membuat backup. Silakan coba lagi.');
        } finally {
            setBackingUp(false);
        }
    };

    /** Bungkus elemen dengan tooltip kanan hanya saat sidebar mode ikon. */
    const withRailTooltip = (key: string, label: string, node: React.ReactElement) =>
        showCollapsedUI ? (
            <Tooltip key={key}>
                <TooltipTrigger asChild>{node}</TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
            </Tooltip>
        ) : (
            <div key={key}>{node}</div>
        );

    const renderItem = (item: (typeof visibleMenu)[number]) => {
        const Icon = item.icon;
        const groupActive = activeGroupLabel === item.label;

        if (!item.children) {
            return withRailTooltip(
                item.label,
                item.label,
                <Link href={item.href!} className={cn(navItemBase, groupActive && navItemActive, showCollapsedUI && 'justify-center px-0')}>
                    {groupActive && !showCollapsedUI && <span className="bg-primary absolute inset-y-1.5 left-0 w-1 rounded-r-full" />}
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {!showCollapsedUI && <span className="truncate">{item.label}</span>}
                </Link>,
            );
        }

        if (showCollapsedUI) {
            return (
                <Tooltip key={item.label}>
                    <DropdownMenu>
                        <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                                <button type="button" className={cn(navItemBase, 'justify-center px-0', groupActive && navItemActive)}>
                                    <Icon className="h-[18px] w-[18px] shrink-0" />
                                </button>
                            </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <DropdownMenuContent side="right" align="start" className="min-w-48">
                            <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {item.children.map((child) => (
                                <DropdownMenuItem key={child.href} asChild>
                                    <Link href={child.href} className={cn(matches(path, child.href) && 'text-primary-text font-medium')}>
                                        {child.label}
                                    </Link>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
            );
        }

        const isOpen = openGroup === item.label;

        return (
            <Collapsible key={item.label} open={isOpen} onOpenChange={(open) => setOpenGroup(open ? item.label : null)}>
                <CollapsibleTrigger asChild>
                    <button type="button" className={cn(navItemBase, groupActive && 'text-gray-900 dark:text-gray-100')}>
                        <Icon className={cn('h-[18px] w-[18px] shrink-0', groupActive && 'text-primary-text')} />
                        <span className="flex-1 truncate text-left">{item.label}</span>
                        {groupActive && !isOpen && <span className="bg-primary size-1.5 rounded-full" />}
                        <ChevronDown className={cn('h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200', isOpen && 'rotate-180')} />
                    </button>
                </CollapsibleTrigger>

                <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
                    <div className="relative mt-0.5 mb-1 ml-[21px] flex flex-col gap-0.5 border-l border-gray-200 pl-3 dark:border-gray-800">
                        {item.children.map((child) => {
                            const childActive = matches(path, child.href);
                            return (
                                <Link
                                    key={child.href}
                                    href={child.href}
                                    className={cn(
                                        'relative truncate rounded-md px-2.5 py-1.5 text-[13px] text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800/70 dark:hover:text-gray-100',
                                        childActive && cn(navItemActive, 'font-medium'),
                                    )}
                                >
                                    {childActive && (
                                        <span className="bg-primary absolute top-1/2 -left-[13px] h-4 w-0.5 -translate-y-1/2 rounded-full" />
                                    )}
                                    {child.label}
                                </Link>
                            );
                        })}
                    </div>
                </CollapsibleContent>
            </Collapsible>
        );
    };

    // Kelompokkan entry berurutan dengan section yang sama di bawah satu judul.
    const sections = visibleMenu.reduce<{ title?: string; items: typeof visibleMenu }[]>((acc, item) => {
        const last = acc[acc.length - 1];
        if (last && last.title === item.section) last.items.push(item);
        else acc.push({ title: item.section, items: [item] });
        return acc;
    }, []);

    const user = props.auth?.user;
    const pageTitle = active?.childLabel ?? active?.group.label ?? 'Sistem BMS';
    const pageParent = active?.childLabel ? active.group.label : null;
    const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    return (
        <TooltipProvider delayDuration={150}>
            <div className="flex min-h-screen bg-gray-50 dark:bg-gray-950">
                {/* Sidebar */}
                <aside
                    className={cn(
                        'fixed inset-y-0 left-0 z-40 flex w-72 transform flex-col overflow-hidden border-r border-gray-200 bg-white shadow-xl transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:translate-x-0 lg:self-start lg:shadow-none dark:border-gray-800 dark:bg-gray-900',
                        sidebarOpen ? 'translate-x-0' : '-translate-x-full',
                        collapsed && 'lg:w-[72px]',
                    )}
                >
                    {/* Brand */}
                    <div className={cn('flex h-16 shrink-0 items-center gap-3 px-4', showCollapsedUI && 'justify-center px-0')}>
                        <Link href="/dashboard" className="flex min-w-0 items-center gap-3">
                            <span className="bg-primary/10 ring-primary/20 dark:bg-primary/20 flex size-10 shrink-0 items-center justify-center rounded-xl ring-1">
                                <AppLogoIcon className="size-8 object-contain" />
                            </span>
                            {!showCollapsedUI && (
                                <span className="flex min-w-0 flex-col leading-tight">
                                    <span className="truncate font-semibold text-gray-900 dark:text-gray-100">Sistem BMS</span>
                                    <span className="truncate text-[11px] text-gray-500 dark:text-gray-400">Supply Chain SPPG / MBG</span>
                                </span>
                            )}
                        </Link>
                        {!isDesktop && (
                            <button
                                type="button"
                                onClick={() => setSidebarOpen(false)}
                                className="ml-auto rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                                aria-label="Tutup menu"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        )}
                    </div>

                    <div className="mx-4 h-px shrink-0 bg-gray-100 dark:bg-gray-800" />

                    <nav className={cn('themed-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-4', showCollapsedUI && 'px-2.5')}>
                        {sections.map((section, i) => (
                            <div key={section.title ?? i} className="flex flex-col gap-0.5">
                                {section.title &&
                                    (showCollapsedUI ? (
                                        i > 0 && <div className="mx-auto mb-2 h-px w-6 bg-gray-200 dark:bg-gray-800" />
                                    ) : (
                                        <p className="mb-1 px-3 text-[11px] font-semibold tracking-wider text-gray-400 uppercase dark:text-gray-500">
                                            {section.title}
                                        </p>
                                    ))}
                                {section.items.map(renderItem)}
                            </div>
                        ))}
                    </nav>

                    {can('system.backup.manage') && (
                        <div className={cn('mt-1 mb-3 shrink-0', showCollapsedUI ? 'mx-2.5' : 'mx-3')}>
                            {withRailTooltip(
                                'backup',
                                'Backup Data',
                                <button
                                    type="button"
                                    onClick={handleBackup}
                                    disabled={backingUp}
                                    className={cn(
                                        'bg-primary text-primary-foreground hover:bg-primary/90 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                                        showCollapsedUI && 'justify-center px-0',
                                    )}
                                >
                                    {backingUp ? (
                                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                                    ) : (
                                        <DatabaseBackup className="h-4 w-4 shrink-0" />
                                    )}
                                    {!showCollapsedUI && <span>{backingUp ? 'Membuat backup...' : 'Backup Data'}</span>}
                                </button>,
                            )}
                        </div>
                    )}

                    {/* Toggle collapse (desktop) */}
                    {isDesktop && (
                        <div className="shrink-0 border-t border-gray-100 p-2 dark:border-gray-800">
                            <button
                                type="button"
                                onClick={toggleCollapsed}
                                className={cn(
                                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100',
                                    showCollapsedUI && 'justify-center px-0',
                                )}
                                title={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
                            >
                                {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                                {!showCollapsedUI && <span>Perkecil sidebar</span>}
                            </button>
                        </div>
                    )}
                </aside>

                {/* Overlay mobile */}
                {sidebarOpen && (
                    <div className="fixed inset-0 z-30 bg-gray-950/40 backdrop-blur-[2px] lg:hidden" onClick={() => setSidebarOpen(false)} />
                )}

                {/* Main area */}
                <div className="flex min-w-0 flex-1 flex-col">
                    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-gray-200/80 bg-white/80 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-white/70 sm:px-6 dark:border-gray-800/80 dark:bg-gray-900/80 dark:supports-[backdrop-filter]:bg-gray-900/70">
                        <button
                            type="button"
                            aria-label="Buka menu"
                            className="-ml-1 rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 lg:hidden dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                            onClick={() => setSidebarOpen(true)}
                        >
                            <Menu className="h-5 w-5" />
                        </button>

                        {/* Judul halaman + breadcrumb */}
                        <div className="flex min-w-0 flex-col">
                            <div className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-gray-500">
                                {pageParent ? (
                                    <>
                                        <span className="truncate">{pageParent}</span>
                                        <ChevronRight className="h-3 w-3 shrink-0" />
                                        <span className="truncate text-gray-500 dark:text-gray-400">{pageTitle}</span>
                                    </>
                                ) : (
                                    <span className="hidden truncate sm:inline">{today}</span>
                                )}
                            </div>
                            <h1 className="truncate text-base leading-tight font-semibold text-gray-900 sm:text-lg dark:text-gray-100">
                                {pageTitle}
                            </h1>
                        </div>

                        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                            <InstallAppButton />

                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <button
                                        type="button"
                                        onClick={toggleDarkMode}
                                        aria-label={isDark ? 'Mode Terang' : 'Mode Gelap'}
                                        className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                                    >
                                        {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent>{isDark ? 'Mode Terang' : 'Mode Gelap'}</TooltipContent>
                            </Tooltip>

                            {user && (
                                <>
                                    <div className="mx-1 hidden h-8 w-px bg-gray-200 sm:block dark:bg-gray-800" />
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <button
                                                type="button"
                                                className="flex cursor-pointer items-center gap-2.5 rounded-full py-1 pr-1 pl-1 transition-colors hover:bg-gray-100 sm:pr-3 dark:hover:bg-gray-800"
                                            >
                                                <span className="ring-primary/30 rounded-full ring-2 ring-offset-1 ring-offset-white dark:ring-offset-gray-900">
                                                    <UserAvatar avatarUrl={user.avatar_url} name={user.name} />
                                                </span>
                                                <div className="hidden flex-col items-start sm:flex">
                                                    <span className="max-w-40 truncate text-sm leading-tight font-medium text-gray-800 dark:text-gray-200">
                                                        {user.name}
                                                    </span>
                                                    {user.roles?.[0]?.name && (
                                                        <span className="text-xs leading-tight text-gray-400 capitalize dark:text-gray-500">
                                                            {user.roles[0].name}
                                                        </span>
                                                    )}
                                                </div>
                                                <ChevronDown className="hidden h-4 w-4 text-gray-400 sm:inline dark:text-gray-500" />
                                            </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-64">
                                            <div className="flex items-center gap-3 px-2 py-2">
                                                <UserAvatar avatarUrl={user.avatar_url} name={user.name} />
                                                <div className="flex min-w-0 flex-col">
                                                    <span className="truncate text-sm font-medium">
                                                        {greeting()}, {user.name.split(' ')[0]}
                                                    </span>
                                                    <span className="truncate text-xs text-gray-500 dark:text-gray-400">{user.email}</span>
                                                </div>
                                            </div>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem asChild>
                                                <Link href={route('profile.edit')} className="flex items-center gap-2">
                                                    <Settings className="h-4 w-4" />
                                                    Pengaturan Akun
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={handleLogout}
                                                className="flex items-center gap-2 text-red-600 focus:bg-red-50 focus:text-red-600 dark:text-red-400 dark:focus:bg-red-950"
                                            >
                                                <LogOut className="h-4 w-4" />
                                                Logout
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </>
                            )}
                        </div>
                    </header>

                    <main className="relative flex-1 p-4 sm:p-6">
                        {/* Electric blue ambient light — sits behind the page content, not tied to any one component. */}
                        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
                            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_color-mix(in_srgb,var(--primary)_70%,transparent),_color-mix(in_srgb,var(--primary)_30%,transparent)_45%,_transparent_75%)] blur-3xl" />
                        </div>
                        {children}
                    </main>
                </div>
            </div>
        </TooltipProvider>
    );
}
