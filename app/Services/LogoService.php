<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Logo aplikasi yang bisa diganti admin (Admin > Tampilan). Dipakai di sidebar,
 * halaman login, favicon, dan halaman error. Tanpa logo unggahan, logo bawaan
 * di public/logo-icon.png yang dipakai.
 *
 * Ikon PWA (manifest.webmanifest) sengaja tetap logo bawaan: ukurannya harus pas
 * 192/512 px dan disimpan browser saat aplikasi dipasang.
 */
class LogoService
{
    public const DEFAULT_URL = '/logo-icon.png?v=20261215';

    /** SVG tidak diterima: file di disk public bisa dibuka langsung dan SVG bisa berisi skrip. */
    public const ALLOWED_MIMES = ['png', 'jpg', 'jpeg', 'webp'];

    public const MAX_KB = 2048;

    private const SETTING_KEY = 'logo_path';

    private const CACHE_KEY = 'appearance.logo_path';

    private const DIRECTORY = 'branding';

    public function path(): ?string
    {
        try {
            $path = Cache::rememberForever(
                self::CACHE_KEY,
                fn () => (string) AppSetting::where('key', self::SETTING_KEY)->value('value'),
            );
        } catch (Throwable) {
            // Halaman error tetap harus tampil walau database bermasalah.
            return null;
        }

        return $path !== '' ? $path : null;
    }

    public function url(): string
    {
        $path = $this->path();

        if ($path === null) {
            return self::DEFAULT_URL;
        }

        // Nama file sudah unik per unggahan, jadi tidak tertahan cache browser/Cloudflare.
        return Storage::disk('public')->url($path);
    }

    public function isCustom(): bool
    {
        return $this->path() !== null;
    }

    public function update(UploadedFile $file, User $user): void
    {
        $newPath = $file->store(self::DIRECTORY, 'public');

        try {
            $oldPath = DB::transaction(function () use ($newPath, $user) {
                $old = AppSetting::where('key', self::SETTING_KEY)->lockForUpdate()->value('value');

                AppSetting::updateOrCreate(['key' => self::SETTING_KEY], ['value' => $newPath]);

                $this->log('LOGO_UPDATED', 'Logo aplikasi diganti.', $old, $newPath, $user);

                return $old;
            });
        } catch (Throwable $e) {
            Storage::disk('public')->delete($newPath);

            throw $e;
        }

        Cache::forget(self::CACHE_KEY);

        if ($oldPath) {
            Storage::disk('public')->delete($oldPath);
        }
    }

    public function reset(User $user): void
    {
        $oldPath = DB::transaction(function () use ($user) {
            $setting = AppSetting::where('key', self::SETTING_KEY)->lockForUpdate()->first();

            if ($setting === null) {
                return null;
            }

            $setting->delete();

            $this->log('LOGO_RESET', 'Logo aplikasi dikembalikan ke bawaan.', $setting->value, null, $user);

            return $setting->value;
        });

        Cache::forget(self::CACHE_KEY);

        if ($oldPath) {
            Storage::disk('public')->delete($oldPath);
        }
    }

    private function log(string $action, string $description, ?string $old, ?string $new, User $user): void
    {
        AuditLog::create([
            'user_id' => $user->id,
            'action' => $action,
            'description' => $description,
            'old_data' => ['logo_path' => $old],
            'new_data' => ['logo_path' => $new],
        ]);
    }
}
