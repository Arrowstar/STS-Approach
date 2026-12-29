import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'STS Approach — Space Shuttle Landing Simulator',
  description:
    'First-person Space Shuttle landing simulator featuring an authentic collimated HUD, realistic glider aerodynamics, customizable weather, touchdown scoring, and 3D replay analysis.',
  openGraph: {
    title: 'STS Approach — Space Shuttle Landing Simulator',
    description:
      'First-person Space Shuttle landing simulator with authentic HUD, aerodynamics, customizable weather, scoring, and 3D replay.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'STS Approach — Space Shuttle Landing Simulator',
    description:
      'First-person Space Shuttle landing simulator with authentic HUD, aerodynamics, customizable weather, scoring, and 3D replay.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#070b11',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-[#070b11] text-[#eef2f6] font-sans antialiased overflow-hidden select-none" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
