<?php

use App\Models\AppSetting;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\LogoService;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Storage::fake('public');
    $this->seed(RoleAndPermissionSeeder::class);
    $this->withoutVite();

    $this->admin = User::factory()->create();
    $this->admin->assignRole('admin');
});

it('uses the default logo when none was uploaded', function () {
    expect(app(LogoService::class)->url())->toBe(LogoService::DEFAULT_URL);

    $this->actingAs($this->admin)
        ->get(route('admin.appearance.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('logo', LogoService::DEFAULT_URL)
            ->where('logoIsCustom', false));
});

it('uploads a logo, shares it and logs the change', function () {
    $this->actingAs($this->admin)
        ->post(route('admin.appearance.logo.update'), ['logo' => UploadedFile::fake()->image('logo.png', 256, 256)])
        ->assertSessionHasNoErrors();

    $path = AppSetting::where('key', 'logo_path')->value('value');
    Storage::disk('public')->assertExists($path);

    $this->actingAs($this->admin)
        ->get(route('admin.appearance.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('logo', Storage::disk('public')->url($path))
            ->where('logoIsCustom', true));

    expect(AuditLog::where('action', 'LOGO_UPDATED')->firstOrFail()->new_data['logo_path'])->toBe($path);
});

it('deletes the previous file when the logo is replaced', function () {
    $this->actingAs($this->admin)->post(route('admin.appearance.logo.update'), ['logo' => UploadedFile::fake()->image('a.png')]);
    $first = AppSetting::where('key', 'logo_path')->value('value');

    $this->actingAs($this->admin)->post(route('admin.appearance.logo.update'), ['logo' => UploadedFile::fake()->image('b.png')]);
    $second = AppSetting::where('key', 'logo_path')->value('value');

    expect($second)->not->toBe($first);
    Storage::disk('public')->assertMissing($first);
    Storage::disk('public')->assertExists($second);
});

it('resets to the default logo and removes the file', function () {
    $this->actingAs($this->admin)->post(route('admin.appearance.logo.update'), ['logo' => UploadedFile::fake()->image('a.png')]);
    $path = AppSetting::where('key', 'logo_path')->value('value');

    $this->actingAs($this->admin)
        ->delete(route('admin.appearance.logo.destroy'))
        ->assertSessionHasNoErrors();

    Storage::disk('public')->assertMissing($path);
    expect(app(LogoService::class)->url())->toBe(LogoService::DEFAULT_URL)
        ->and(AuditLog::where('action', 'LOGO_RESET')->exists())->toBeTrue();
});

it('rejects files that are not allowed', function (UploadedFile $file) {
    $this->actingAs($this->admin)
        ->post(route('admin.appearance.logo.update'), ['logo' => $file])
        ->assertSessionHasErrors('logo');

    expect(AppSetting::where('key', 'logo_path')->exists())->toBeFalse();
})->with([
    'svg' => fn () => UploadedFile::fake()->create('logo.svg', 10, 'image/svg+xml'),
    'pdf' => fn () => UploadedFile::fake()->create('logo.pdf', 10, 'application/pdf'),
    'too large' => fn () => UploadedFile::fake()->image('logo.png')->size(3000),
]);

it('refuses users without the permission', function () {
    $user = User::factory()->create();
    $user->assignRole('finance');

    $this->actingAs($user)
        ->post(route('admin.appearance.logo.update'), ['logo' => UploadedFile::fake()->image('logo.png')])
        ->assertForbidden();
    $this->actingAs($user)->delete(route('admin.appearance.logo.destroy'))->assertForbidden();

    expect(AppSetting::count())->toBe(0);
});
