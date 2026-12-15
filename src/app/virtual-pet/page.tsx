import type { Metadata } from 'next';
import VirtualPetStudio from '@/components/virtual-pet/VirtualPetStudio';

export const metadata: Metadata = {
  title: '虚拟宠物孪生 · 虚拟撸宠室 · PawTique / CHOICE',
  description: '上传宠物照片，生成可互动抚摸的 2.5D 柔体虚拟宠物孪生。摸头、挠下巴、顺毛、喂零食并保存专属纪念卡。',
};

export default function VirtualPetRoutePage() {
  return <VirtualPetStudio />;
}
