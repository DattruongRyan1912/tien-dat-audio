import type { Metadata, Viewport } from 'next'
import { Manrope } from 'next/font/google'
import './globals.css'
import ConditionalLayout from '@/components/ConditionalLayout'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { ToastProvider } from '@/components/ui/toast'
import { buildAIReadableStructuredData } from '@/lib/seo-strategy'
import MicrosoftClarity from '@/components/analytics/MicrosoftClarity'
import SiteAnalytics from '@/components/analytics/SiteAnalytics'
import { validateClarityProjectId } from '@/lib/analytics-insights'
import { getPublicSiteSettings } from '@/lib/public-site-settings'
import { THEME_STORAGE_KEY } from '@/lib/theme-storage'

const manrope = Manrope({
  subsets: ["latin", "vietnamese"],
  variable: "--font-manrope",
});

const themeBootstrapScript = `try{const stored=localStorage.getItem('${THEME_STORAGE_KEY}');const preferred=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';const mode=stored==='light'||stored==='dark'?stored:stored==='system'?preferred:'light';const root=document.documentElement;root.dataset.theme=mode;root.classList.toggle('dark',mode==='dark');root.classList.toggle('light',mode==='light');root.style.colorScheme=mode}catch{}`

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://tiendataudioquangngai.id.vn'),
  applicationName: 'Tiến Đạt Audio',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/images/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon.ico', type: 'image/x-icon' },
    ],
    apple: [{ url: '/images/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080808' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { seoConfig, profile } = await getPublicSiteSettings()
  const discoveryStructuredData = buildAIReadableStructuredData(seoConfig, profile)
  const clarityProjectId = validateClarityProjectId(process.env.NEXT_PUBLIC_CLARITY_ID)

  return (
    <html lang="vi" data-scroll-behavior="smooth" data-theme="light" className={`${manrope.variable} light`} suppressHydrationWarning>
      <head>
        <script blocking="render" dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="LLM-readable site information" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(discoveryStructuredData),
          }}
        />
      </head>
      <body className="antialiased min-h-screen">
        <ToastProvider>
          <ThemeProvider initialMode="light">
            <ConditionalLayout profile={profile}>
              {children}
            </ConditionalLayout>
          </ThemeProvider>
        </ToastProvider>
        <SiteAnalytics />
        {clarityProjectId && <MicrosoftClarity projectId={clarityProjectId} />}
      </body>
    </html>
  );
}
