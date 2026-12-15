import { Button } from '@/shared/components/ui/button';
import { FieldError } from '@/shared/components/ui/field-error';
import { confirmAction } from '@/shared/lib/alerts';
import { router, usePage } from '@inertiajs/react';
import { ImageUp, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/webp';

/**
 * Ganti logo aplikasi (sidebar, halaman login, favicon). Pratinjau tampil lokal
 * sebelum disimpan; setelah disimpan semua pengguna melihat logo baru.
 */
export function LogoSettings({ isCustom, defaultLogo }: { isCustom: boolean; defaultLogo: string }) {
    const currentLogo = usePage<{ logo?: string }>().props.logo || defaultLogo;
    const inputRef = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        if (!file) {
            setPreview(null);
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);

    const clearSelection = () => {
        setFile(null);
        if (inputRef.current) inputRef.current.value = '';
    };

    const pick = (selected: File | undefined) => {
        setError(null);
        if (!selected) return;
        if (!ACCEPT.split(',').includes(selected.type)) {
            setError('Logo harus berformat PNG, JPG, atau WEBP.');
            return;
        }
        if (selected.size > MAX_BYTES) {
            setError('Ukuran logo maksimal 2 MB.');
            return;
        }
        setFile(selected);
    };

    const save = () => {
        if (!file) return;
        router.post(
            route('admin.appearance.logo.update'),
            { logo: file },
            {
                forceFormData: true,
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
                onSuccess: clearSelection,
                onError: (errors) => setError(errors.logo ?? 'Gagal mengunggah logo.'),
            },
        );
    };

    const reset = async () => {
        const ok = await confirmAction({
            title: 'Kembalikan logo bawaan?',
            text: 'Logo unggahan akan dihapus untuk semua pengguna.',
            confirmText: 'Ya, kembalikan',
        });
        if (!ok) return;
        router.delete(route('admin.appearance.logo.destroy'), {
            preserveScroll: true,
            onStart: () => setProcessing(true),
            onFinish: () => setProcessing(false),
            onSuccess: clearSelection,
        });
    };

    const shown = preview ?? currentLogo;

    return (
        <section className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Logo Aplikasi</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    Tampil di sidebar, halaman login, dan ikon tab browser. Gunakan gambar persegi berlatar transparan (PNG/WEBP), maksimal 2 MB.
                </p>
            </div>

            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                {/* Pratinjau di latar terang & gelap */}
                <div className="flex shrink-0 gap-3">
                    <div className="flex size-24 items-center justify-center rounded-xl border border-gray-200 bg-white p-3">
                        <img src={shown} alt="Pratinjau logo" className="max-h-full max-w-full object-contain" />
                    </div>
                    <div className="flex size-24 items-center justify-center rounded-xl border border-gray-800 bg-gray-900 p-3">
                        <img src={shown} alt="Pratinjau logo mode gelap" className="max-h-full max-w-full object-contain" />
                    </div>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />

                    <div className="text-sm text-gray-600 dark:text-gray-400">
                        {file ? (
                            <>
                                File dipilih: <span className="font-medium text-gray-900 dark:text-gray-100">{file.name}</span>{' '}
                                <span className="text-xs">({(file.size / 1024).toFixed(0)} KB) — belum disimpan</span>
                            </>
                        ) : isCustom ? (
                            'Saat ini memakai logo unggahan.'
                        ) : (
                            'Saat ini memakai logo bawaan.'
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outline" disabled={processing} onClick={() => inputRef.current?.click()}>
                            <ImageUp className="h-4 w-4" />
                            {file ? 'Pilih Gambar Lain' : 'Pilih Gambar'}
                        </Button>
                        {file && (
                            <>
                                <Button type="button" disabled={processing} onClick={save}>
                                    {processing ? 'Menyimpan...' : 'Simpan Logo'}
                                </Button>
                                <Button type="button" variant="ghost" disabled={processing} onClick={clearSelection}>
                                    Batal
                                </Button>
                            </>
                        )}
                        {!file && isCustom && (
                            <Button type="button" variant="ghost" disabled={processing} onClick={reset}>
                                <RotateCcw className="h-4 w-4" />
                                Kembali ke Bawaan
                            </Button>
                        )}
                    </div>

                    <FieldError message={error ?? undefined} />
                </div>
            </div>
        </section>
    );
}
