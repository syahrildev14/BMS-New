<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\LogoService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class LogoController extends Controller
{
    public function update(Request $request, LogoService $service): RedirectResponse
    {
        $validated = $request->validate([
            'logo' => ['required', 'image', 'mimes:'.implode(',', LogoService::ALLOWED_MIMES), 'max:'.LogoService::MAX_KB],
        ], [
            'logo.mimes' => 'Logo harus berformat PNG, JPG, atau WEBP.',
            'logo.max' => 'Ukuran logo maksimal 2 MB.',
        ]);

        $service->update($validated['logo'], $request->user());

        return back()->with('success', 'Logo berhasil diganti.');
    }

    public function destroy(Request $request, LogoService $service): RedirectResponse
    {
        $service->reset($request->user());

        return back()->with('success', 'Logo dikembalikan ke bawaan.');
    }
}
