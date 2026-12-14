import type { AspectPreset } from '../types/studio';

export interface SamplePhoto {
  id: string;
  title: string;
  category: string;
  challenge: string;
  url: string;
  aspectClass: string;
}

export const SAMPLE_PHOTOS: SamplePhoto[] = [
  {
    id: 'sample-sneaker',
    title: 'Sculptural Running Sneaker',
    category: 'E-Commerce',
    challenge: 'Concrete pedestal separation',
    url: '/src/assets/images/sample_sneaker_product_1797235753706.jpg',
    aspectClass: 'aspect-[4/3]',
  },
  {
    id: 'sample-portrait',
    title: 'Editorial Studio Portrait',
    category: 'Portrait',
    challenge: 'Wavy hair & gallery depth',
    url: '/src/assets/images/sample_portrait_editorial_1797235753352.jpg',
    aspectClass: 'aspect-[3/4]',
  },
  {
    id: 'sample-ceramic',
    title: 'Fluted Stoneware & Eucalyptus',
    category: 'Still Life',
    challenge: 'Fine botanical stems & leaves',
    url: '/src/assets/images/sample_ceramic_vessel_1797235754851.jpg',
    aspectClass: 'aspect-[4/3]',
  },
  {
    id: 'sample-headphones',
    title: 'Anodized Over-Ear Headphones',
    category: 'Hardware',
    challenge: 'Enclosed headband negative space',
    url: '/src/assets/images/sample_headphones_audio_1797235757806.jpg',
    aspectClass: 'aspect-[4/3]',
  },
];

export const STUDIO_SOLID_SWATCHES = [
  { name: 'Pure White', hex: '#FFFFFF' },
  { name: 'Gallery Paper', hex: '#F4F3EF' },
  { name: 'Cool Plaster', hex: '#E9ECEF' },
  { name: 'Warm Sand', hex: '#E7DFD3' },
  { name: 'Sage Mist', hex: '#DCE3DD' },
  { name: 'Slate Blue', hex: '#CBD5E1' },
  { name: 'Studio Graphite', hex: '#27272A' },
  { name: 'Obsidian', hex: '#111113' },
];

export interface GradientPreset {
  id: string;
  name: string;
  stops: [string, string];
  angle: number;
  css: string;
}

export const STUDIO_GRADIENTS: GradientPreset[] = [
  {
    id: 'grad-alabaster',
    name: 'Soft Studio',
    stops: ['#F8F8F6', '#DFDFDA'],
    angle: 165,
    css: 'linear-gradient(165deg, #F8F8F6 0%, #DFDFDA 100%)',
  },
  {
    id: 'grad-slate',
    name: 'Architectural Slate',
    stops: ['#334155', '#0F172A'],
    angle: 155,
    css: 'linear-gradient(155deg, #334155 0%, #0F172A 100%)',
  },
  {
    id: 'grad-cobalt',
    name: 'Nordic Ice',
    stops: ['#EFF6FF', '#DBEAFE'],
    angle: 145,
    css: 'linear-gradient(145deg, #EFF6FF 0%, #DBEAFE 100%)',
  },
  {
    id: 'grad-limestone',
    name: 'Warm Travertine',
    stops: ['#F5F0E6', '#DDD2C0'],
    angle: 160,
    css: 'linear-gradient(160deg, #F5F0E6 0%, #DDD2C0 100%)',
  },
  {
    id: 'grad-charcoal',
    name: 'Dark Gallery',
    stops: ['#27272A', '#121214'],
    angle: 180,
    css: 'linear-gradient(180deg, #27272A 0%, #121214 100%)',
  },
  {
    id: 'grad-sage',
    name: 'Muted Celadon',
    stops: ['#EEF3EE', '#CFDAD0'],
    angle: 150,
    css: 'linear-gradient(150deg, #EEF3EE 0%, #CFDAD0 100%)',
  },
];

export const ASPECT_PRESETS: { id: AspectPreset; label: string; ratio?: number }[] = [
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:5', label: '4:5 Social', ratio: 4 / 5 },
  { id: '3:4', label: '3:4 Portrait', ratio: 3 / 4 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
];
