import AppLogoIcon from '@/components/app-logo-icon';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip';
import { detectPlatform, promptInstall, usePwaInstall, type InstallPlatform } from '@/shared/hooks/use-pwa-install';
import { cn } from '@/shared/lib/utils';
import { Download, MoreVertical, Plus, Share, SquarePlus } from 'lucide-react';
import { useState } from 'react';

interface InstallAppButtonProps {
    /** `header` = tombol ringkas di navbar; `block` = tombol lebar penuh (halaman login). */
    variant?: 'header' | 'block';
    className?: string;
}

const steps: Record<InstallPlatform, { icon: typeof Share; text: React.ReactNode }[]> = {
    ios: [
        {
            icon: Share,
            text: (
                <>
                    Buka di <b>Safari</b>, lalu ketuk tombol <b>Bagikan</b> di bilah bawah.
                </>
            ),
        },
        {
            icon: SquarePlus,
            text: (
                <>
                    Gulir dan pilih <b>Tambah ke Layar Utama</b>.
                </>
            ),
        },
        {
            icon: Plus,
            text: (
                <>
                    Ketuk <b>Tambah</b>. Ikon BMS akan muncul di layar utama.
                </>
            ),
        },
    ],
    android: [
        {
            icon: MoreVertical,
            text: (
                <>
                    Buka di <b>Chrome</b>, lalu ketuk menu <b>⋮</b> di kanan atas.
                </>
            ),
        },
        {
            icon: SquarePlus,
            text: (
                <>
                    Pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.
                </>
            ),
        },
        {
            icon: Plus,
            text: (
                <>
                    Konfirmasi dengan <b>Instal</b>.
                </>
            ),
        },
    ],
    desktop: [
        {
            icon: Download,
            text: (
                <>
                    Gunakan <b>Chrome</b> atau <b>Edge</b>, lalu klik ikon <b>Instal</b> di ujung kanan kolom alamat.
                </>
            ),
        },
        {
            icon: MoreVertical,
            text: (
                <>
                    Atau buka menu <b>⋮</b> → <b>Simpan dan bagikan</b> / <b>Aplikasi</b> → <b>Instal BMS</b>.
                </>
            ),
        },
        { icon: Plus, text: <>BMS akan terbuka di jendela sendiri dan bisa disematkan ke taskbar.</> },
    ],
};

/**
 * Tombol "Download Aplikasi" (PWA). Memakai prompt bawaan browser bila tersedia,
 * selain itu menampilkan panduan pemasangan sesuai perangkat. Disembunyikan bila
 * aplikasi sudah terpasang / sedang dibuka sebagai aplikasi.
 */
export function InstallAppButton({ variant = 'header', className }: InstallAppButtonProps) {
    const { installed } = usePwaInstall();
    const [guideOpen, setGuideOpen] = useState(false);
    const [platform, setPlatform] = useState<InstallPlatform>('desktop');

    if (installed) return null;

    const handleClick = async () => {
        const prompted = await promptInstall();
        if (!prompted) {
            setPlatform(detectPlatform());
            setGuideOpen(true);
        }
    };

    const button =
        variant === 'block' ? (
            <div className="flex flex-col gap-4">
                <div className="text-muted-foreground flex items-center gap-3 text-xs">
                    <span className="bg-border h-px flex-1" />
                    atau
                    <span className="bg-border h-px flex-1" />
                </div>
                <button
                    type="button"
                    onClick={handleClick}
                    className={cn(
                        'group border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10 flex w-full items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition-colors',
                        className,
                    )}
                >
                    <span className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg shadow-sm transition-transform group-hover:scale-105">
                        <Download className="size-4" />
                    </span>
                    <span className="flex flex-col">
                        <span className="text-primary-text text-sm font-semibold">Download Aplikasi BMS</span>
                        <span className="text-muted-foreground text-xs">Pasang di HP atau laptop, buka langsung tanpa browser</span>
                    </span>
                </button>
            </div>
        ) : (
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        type="button"
                        onClick={handleClick}
                        className={cn(
                            'border-primary/30 bg-primary/10 text-primary-text hover:bg-primary hover:text-primary-foreground dark:bg-primary/20 flex h-9 items-center gap-2 rounded-full border px-2.5 text-sm font-medium transition-colors sm:px-3.5',
                            className,
                        )}
                    >
                        <Download className="h-4 w-4" />
                        <span className="hidden md:inline">Download Aplikasi</span>
                    </button>
                </TooltipTrigger>
                <TooltipContent className="md:hidden">Download Aplikasi</TooltipContent>
            </Tooltip>
        );

    return (
        <>
            {button}
            <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <div className="mb-2 flex items-center gap-3">
                            <AppLogoIcon className="size-11 object-contain" />
                            <div>
                                <DialogTitle>Pasang Aplikasi BMS</DialogTitle>
                                <DialogDescription>Akses lebih cepat langsung dari layar utama.</DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>
                    <ol className="flex flex-col gap-3">
                        {steps[platform].map(({ icon: Icon, text }, i) => (
                            <li
                                key={i}
                                className="flex items-start gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-800/50 dark:text-gray-300"
                            >
                                <span className="bg-primary/10 text-primary-text dark:bg-primary/20 flex size-7 shrink-0 items-center justify-center rounded-md">
                                    <Icon className="size-4" />
                                </span>
                                <span className="pt-1">{text}</span>
                            </li>
                        ))}
                    </ol>
                </DialogContent>
            </Dialog>
        </>
    );
}
