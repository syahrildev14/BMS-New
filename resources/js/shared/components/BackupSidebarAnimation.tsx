import { Lottie } from 'lottie-react';
import animationData from '@/assets/car-loading.json';

// Animasi "Car loading" (16:9) di atas tombol backup sidebar (2026-12-15, menggantikan Data_visualization).
export default function BackupSidebarAnimation() {
  return <Lottie src={animationData} loop autoplay className="mx-auto aspect-video w-48" />;
}
