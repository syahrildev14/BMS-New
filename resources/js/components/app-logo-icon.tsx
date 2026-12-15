import { usePage } from '@inertiajs/react';
import { ImgHTMLAttributes } from 'react';

export const DEFAULT_LOGO = '/logo-icon.png?v=20261215';

/** Logo aplikasi; bisa diganti admin di Admin > Tampilan (shared prop `logo`). */
export default function AppLogoIcon(props: ImgHTMLAttributes<HTMLImageElement>) {
    const logo = usePage<{ logo?: string }>().props.logo;
    return <img src={logo || DEFAULT_LOGO} alt="Logo" {...props} />;
}
