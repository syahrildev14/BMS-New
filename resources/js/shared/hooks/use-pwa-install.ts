import { useSyncExternalStore } from 'react';

/**
 * Status pemasangan PWA (2026-12-15).
 *
 * `beforeinstallprompt` bisa terpicu sebelum React selesai mount, jadi event ditangkap
 * di level modul (file ini diimpor dari app.tsx) lalu dibagikan ke semua komponen
 * lewat useSyncExternalStore. Browser tanpa event ini (Safari iOS, Firefox) tetap
 * mendapat tombol, tetapi yang muncul adalah panduan pemasangan manual.
 */
interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
    /** Prompt asli browser tersedia (Chrome/Edge/Android). */
    canPrompt: boolean;
    /** Aplikasi sedang berjalan sebagai PWA terpasang, atau baru saja dipasang. */
    installed: boolean;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let state: PwaState = { canPrompt: false, installed: false };
const listeners = new Set<() => void>();

const setState = (next: Partial<PwaState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
};

const isStandalone = () =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

if (typeof window !== 'undefined') {
    state = { canPrompt: false, installed: isStandalone() };

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e as BeforeInstallPromptEvent;
        setState({ canPrompt: true });
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        setState({ canPrompt: false, installed: true });
    });
}

const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
};

const SERVER_STATE: PwaState = { canPrompt: false, installed: false };

export type InstallPlatform = 'ios' | 'android' | 'desktop';

export const detectPlatform = (): InstallPlatform => {
    if (typeof navigator === 'undefined') return 'desktop';
    const ua = navigator.userAgent;
    // iPadOS 13+ melaporkan diri sebagai Mac; bedakan lewat dukungan layar sentuh.
    if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/android/i.test(ua)) return 'android';
    return 'desktop';
};

/**
 * Tampilkan prompt pemasangan bawaan browser.
 * @returns `true` bila prompt ditampilkan (apa pun pilihan pengguna), `false` bila tidak tersedia
 *          sehingga pemanggil perlu menampilkan panduan manual.
 */
export async function promptInstall(): Promise<boolean> {
    if (!deferredPrompt) return false;
    const evt = deferredPrompt;
    // Event hanya bisa dipakai sekali.
    deferredPrompt = null;
    setState({ canPrompt: false });
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === 'accepted') setState({ installed: true });
    return true;
}

export function usePwaInstall() {
    return useSyncExternalStore(
        subscribe,
        () => state,
        () => SERVER_STATE,
    );
}
