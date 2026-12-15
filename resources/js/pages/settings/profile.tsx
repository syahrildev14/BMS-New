import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { type FormEventHandler, type ReactElement, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { AppLayout } from '@/layouts/AppLayout';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { SettingsTabs } from '@/shared/components/layout/SettingsTabs';
import { UserAvatar } from '@/shared/components/ui/avatar';
import { Button } from '@/shared/components/ui/button';
import { FieldError } from '@/shared/components/ui/field-error';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { confirmDelete } from '@/shared/lib/alerts';
import type { AppUser } from '@/shared/types/prd.type';

interface ProfileForm {
  name: string;
  email: string;
  [key: string]: string;
}

interface AvatarForm {
  avatar: File | null;
  [key: string]: File | null;
}

export default function Profile({ mustVerifyEmail, status }: { mustVerifyEmail: boolean; status?: string }) {
  const { props } = usePage<{ auth: { user: AppUser } }>();
  const { auth } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const profileForm = useForm<ProfileForm>({ name: auth.user.name, email: auth.user.email });
  const avatarForm = useForm<AvatarForm>({ avatar: null });

  const submitProfile: FormEventHandler = (e) => {
    e.preventDefault();
    profileForm.patch(route('profile.update'));
  };

  const pickAvatar = () => fileInputRef.current?.click();

  const onAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Kosongkan input agar memilih file yang sama lagi (mis. setelah gagal) tetap memicu onChange.
    e.target.value = '';
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    avatarForm.clearErrors('avatar');
    // setData() baru berlaku di render berikutnya, sedangkan post() mengirim data dari render
    // saat ini (avatar masih null). transform() langsung berlaku, jadi file pasti ikut terkirim.
    avatarForm.transform(() => ({ avatar: file }));
    avatarForm.post(route('profile.avatar.update'), {
      forceFormData: true,
      preserveScroll: true,
      onFinish: () => {
        setPreviewUrl(null);
        URL.revokeObjectURL(objectUrl);
      },
    });
  };

  const removeAvatar = async () => {
    const ok = await confirmDelete({ title: 'Hapus foto profil?', text: 'Foto profil akan dikembalikan ke inisial nama.' });
    if (ok) {
      avatarForm.transform((data) => data);
      avatarForm.delete(route('profile.avatar.destroy'), { preserveScroll: true });
    }
  };

  return (
    <>
      <Head title="Pengaturan Akun" />

      <PageHeader title="Pengaturan Akun" description="Kelola profil, foto, dan keamanan akun Anda." breadcrumbs={[{ label: 'Pengaturan' }, { label: 'Profil' }]} />

      <SettingsTabs />

      <div className="flex max-w-xl flex-col gap-8">
        <div className="flex items-center gap-4">
          <UserAvatar avatarUrl={previewUrl ?? auth.user.avatar_url} name={auth.user.name} className="h-16 w-16 text-base" />

          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onAvatarSelected} />
              <Button type="button" variant="outline" size="sm" onClick={pickAvatar} disabled={avatarForm.processing}>
                <Camera className="h-4 w-4" />
                {avatarForm.processing ? 'Mengunggah...' : 'Ganti Foto'}
              </Button>
              {auth.user.avatar_url && (
                <Button type="button" variant="ghost" size="sm" onClick={removeAvatar} disabled={avatarForm.processing}>
                  <Trash2 className="h-4 w-4" />
                  Hapus
                </Button>
              )}
            </div>
            <FieldError message={avatarForm.errors.avatar} />
          </div>
        </div>

        <form onSubmit={submitProfile} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Nama</Label>
            <Input id="name" value={profileForm.data.name} onChange={(e) => profileForm.setData('name', e.target.value)} />
            <FieldError message={profileForm.errors.name} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={profileForm.data.email} onChange={(e) => profileForm.setData('email', e.target.value)} />
            <FieldError message={profileForm.errors.email} />

            {mustVerifyEmail && auth.user.email_verified_at === null && (
              <div className="mt-1 text-sm text-gray-500">
                Email Anda belum terverifikasi.{' '}
                <Link href={route('verification.send')} method="post" as="button" className="text-primary-text underline">
                  Kirim ulang email verifikasi.
                </Link>
                {status === 'verification-link-sent' && <p className="mt-1 text-green-600">Link verifikasi baru telah dikirim.</p>}
              </div>
            )}
          </div>

          <div className="flex items-center gap-4">
            <Button type="submit" disabled={profileForm.processing}>
              {profileForm.processing ? 'Menyimpan...' : 'Simpan'}
            </Button>
            {profileForm.recentlySuccessful && <span className="text-sm text-green-600">Tersimpan</span>}
          </div>
        </form>
      </div>

    </>
  );
}

Profile.layout = (page: ReactElement) => <AppLayout>{page}</AppLayout>;
