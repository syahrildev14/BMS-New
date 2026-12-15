<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">

        <title inertia>{{ config('app.name', 'Laravel') }}</title>

        {{-- Logo bisa diganti admin (Admin > Tampilan); tanpa unggahan pakai ikon bawaan. --}}
        @php($logo = app(\App\Services\LogoService::class))
        @if ($logo->isCustom())
            <link rel="icon" href="{{ $logo->url() }}">
            <link rel="apple-touch-icon" href="{{ $logo->url() }}">
        @else
            <link rel="icon" href="/favicon.ico?v=20261215" sizes="any">
            <link rel="icon" type="image/png" href="/logo-icon.png?v=20261215">
            <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261215">
        @endif

        {{-- PWA (2026-12-15): bisa dipasang seperti aplikasi di HP/laptop --}}
        <link rel="manifest" href="/manifest.webmanifest">
        <meta name="mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-title" content="BMS">
        <meta name="apple-mobile-web-app-status-bar-style" content="default">

        @php($theme = app(\App\Services\AppearanceService::class)->theme())
        <meta name="theme-color" content="{{ $theme['color'] }}">
        <style>:root{--brand:{{ $theme['color'] }};--brand-foreground:{{ $theme['foreground'] }}}</style>

        <link rel="preconnect" href="https://fonts.bunny.net">
        <link href="https://fonts.bunny.net/css?family=poppins:400,500,600,700" rel="stylesheet" />

        @routes
        @viteReactRefresh
        @vite(['resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        @inertiaHead
    </head>
    <body class="font-sans antialiased">
        @inertia
    </body>
</html>
