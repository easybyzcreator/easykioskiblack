import React, { useState, useEffect, useRef, ErrorInfo, ReactNode } from 'react';
import Menu from './components/Menu';
import Admin from './components/Admin';
import Footer from './components/Footer';
import { KDSView } from './components/KDSView';
import { CashierView } from './components/CashierView';
import { SecretAdminModal } from './components/SecretAdminModal';
import { TotemScreensaverOverlay } from './screensaver/TotemScreensaverOverlay';
import { db } from './firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { Settings } from './types';
import { Toaster, toast } from 'sonner';
import { Lock, Maximize2 } from 'lucide-react';
import { DEFAULT_TOTEM_SETTINGS, ensureInitialCatalogSeed } from './services/catalogSeedService';
import { getBrandTheme } from './utils/brandTheme';
import { resolveActiveDisplayProfile } from './utils/displayProfiles';
import { sanitizePixKey } from './utils/pixPayload';
import {
  sanitizeCashAppTag,
  sanitizePaypalUsername,
  sanitizeVenmoUsername,
} from './services/appsScriptGenerator';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false, error: null };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen w-full flex items-center justify-center p-6 text-gray-900"
          style={{ backgroundColor: 'var(--surface-color, #ffffff)' }}
        >
          <div className="bg-white/95 backdrop-blur-md p-8 rounded-3xl shadow-xl max-w-md w-full text-center space-y-4 border border-black/10">
            <h2 className="text-2xl font-serif font-bold text-red-600">Something went wrong</h2>
            <p className="text-sm text-gray-600">
              {this.state.error?.message || 'There was a temporary issue loading this screen.'}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.href = '/';
              }}
              className="w-full py-3 px-6 text-white font-bold rounded-xl shadow-md hover:opacity-90 transition-all cursor-pointer"
              style={{ backgroundColor: 'var(--button-color, var(--primary-color, #865d39))' }}
            >
              Return to Start
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type AppRoute = 'kiosk' | 'mobile_pickup' | 'admin' | 'kds' | 'cashier';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('kiosk');
  const [adminUnlockedFromSecret, setAdminUnlockedFromSecret] = useState(false);
  const [secretModalOpen, setSecretModalOpen] = useState(false);
  const [activeScreen, setActiveScreen] = useState<'intro' | 'selector' | 'menu'>('intro');
  const [settings, setSettings] = useState<Settings>(DEFAULT_TOTEM_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [totemExitLocked, setTotemExitLocked] = useState(false);
  const [totemExitPasswordInput, setTotemExitPasswordInput] = useState('');
  const wasInFullscreenRef = useRef(false);
  const fullscreenEnteredAtRef = useRef<number>(0);
  const routeRef = useRef<AppRoute>('kiosk');
  const lockEnabledRef = useRef<boolean>(false);

  const isProtectedFullscreenRoute = (r: AppRoute) =>
    r === 'kiosk' || r === 'kds' || r === 'cashier';

  useEffect(() => {
    routeRef.current = route;
    if (!isProtectedFullscreenRoute(route)) {
      setTotemExitLocked(false);
      wasInFullscreenRef.current = false;
      fullscreenEnteredAtRef.current = 0;
    } else if (document.fullscreenElement) {
      wasInFullscreenRef.current = true;
      if (!fullscreenEnteredAtRef.current) {
        fullscreenEnteredAtRef.current = Date.now();
      }
    }
  }, [route]);

  useEffect(() => {
    // Opt-in only: must be explicitly enabled in Admin so normal scrolling/tapping never triggers a lock screen
    lockEnabledRef.current = settings.totemFullscreenPasswordLock === true;
    if (!lockEnabledRef.current) {
      setTotemExitLocked(false);
    }
  }, [settings.totemFullscreenPasswordLock]);

  useEffect(() => {
    const syncFullscreen = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      const nowFull = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
      setIsFullscreen(nowFull);
      if (nowFull && isProtectedFullscreenRoute(routeRef.current)) {
        wasInFullscreenRef.current = true;
        fullscreenEnteredAtRef.current = Date.now();
        setTotemExitLocked(false);
      } else if (!nowFull && wasInFullscreenRef.current && isProtectedFullscreenRoute(routeRef.current)) {
        const heldMs = Date.now() - fullscreenEnteredAtRef.current;
        wasInFullscreenRef.current = false;
        fullscreenEnteredAtRef.current = 0;

        // Ignore transient drops (iframe rejection, touch keyboard focus on an input/select, or <1.2s session)
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        const isTypingInField = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
        if (lockEnabledRef.current && heldMs >= 1200 && !isTypingInField) {
          setTotemExitPasswordInput('');
          setTotemExitLocked(true);
        }
      }
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    };
  }, []);

  const handleEnterTotemFullscreen = async () => {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
      setTotemExitLocked(false);
    } catch (err) {
      console.warn('Fullscreen request blocked or unsupported:', err);
    }
  };

  const handleTotemExitUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const adminPass = (settings.adminPassword || 'admin123').trim();
    const customPass = (settings.totemExitPassword || '').trim();
    const entered = totemExitPasswordInput;
    const isValid = entered === adminPass || (Boolean(customPass) && entered === customPass);
    if (isValid) {
      setTotemExitLocked(false);
      setTotemExitPasswordInput('');
      toast.success('Saída da Tela Cheia autorizada!');
    } else {
      toast.error('Senha incorreta! Retornando para a Tela Cheia...');
      setTotemExitPasswordInput('');
      handleEnterTotemFullscreen();
    }
  };

  const navigateTo = (nextRoute: AppRoute, unlocked: boolean = false) => {
    setAdminUnlockedFromSecret(unlocked);
    setRoute(nextRoute);
    try {
      if (nextRoute === 'admin') {
        window.history.pushState({}, '', '/admin');
      } else if (nextRoute === 'kds') {
        window.history.pushState({}, '', '/kds');
      } else if (nextRoute === 'cashier') {
        window.history.pushState({}, '', '/cashier');
      } else if (nextRoute === 'mobile_pickup') {
        window.history.pushState({}, '', '/order');
      } else {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // Ignore history errors inside sandboxed iframes
    }
  };

  useEffect(() => {
    // Trigger automatic catalog preservation & seed on the new app-toten-ebc Firestore
    ensureInitialCatalogSeed().catch((err) => {
      console.warn('Initial catalog seed check warning:', err);
    });

    const syncRouteFromLocation = () => {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      const search = window.location.search.toLowerCase();

      if (
        path === '/cashier' ||
        path.endsWith('/cashier') ||
        path.startsWith('/cashier/') ||
        hash === '#/cashier' ||
        hash === '#cashier' ||
        search.includes('cashier=true')
      ) {
        setRoute('cashier');
      } else if (
        path === '/kds' ||
        path.endsWith('/kds') ||
        hash === '#/kds' ||
        hash === '#kds' ||
        search.includes('kds=true')
      ) {
        setRoute('kds');
      } else if (
        path === '/admin' ||
        path.endsWith('/admin') ||
        hash === '#/admin' ||
        hash === '#admin' ||
        hash.includes('admin') ||
        search.includes('admin=true')
      ) {
        setRoute('admin');
      } else if (
        path === '/order' ||
        path.endsWith('/order') ||
        path.startsWith('/order/') ||
        hash === '#/order' ||
        hash === '#order' ||
        search.includes('mode=mobile')
      ) {
        setRoute('mobile_pickup');
      } else {
        setRoute('kiosk');
      }
    };

    syncRouteFromLocation();
    window.addEventListener('popstate', syncRouteFromLocation);
    window.addEventListener('hashchange', syncRouteFromLocation);

    // Load settings from Firestore
    const unsub = onSnapshot(
      doc(db, 'configuracoes', 'geral'),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as Settings;
          setSettings((prev) => ({
            ...prev,
            ...data,
            language: data.language || prev.language || 'en',
            currency: data.currency || prev.currency || 'USD',
            whatsappCountryCode: data.whatsappCountryCode || '+1',
            salesTaxRate: typeof data.salesTaxRate === 'number' ? data.salesTaxRate : (prev.salesTaxRate ?? 7.75),
            terminalProvider: data.terminalProvider || prev.terminalProvider || 'simulation',
            venmoUsername: data.venmoUsername !== undefined ? sanitizeVenmoUsername(data.venmoUsername) : 'easykioski-demo',
            paypalMeUsername: data.paypalMeUsername !== undefined ? sanitizePaypalUsername(data.paypalMeUsername) : 'easykioskidemo',
            cashAppTag: data.cashAppTag !== undefined ? sanitizeCashAppTag(data.cashAppTag) : 'easykioskidemo',
            pixKey: data.pixKey !== undefined ? sanitizePixKey(data.pixKey) : prev.pixKey,
            allowPayAtCounter: data.allowPayAtCounter !== undefined ? data.allowPayAtCounter : true,
          }));
        }
        setLoading(false);
      },
      (error) => {
        console.error('App: Error loading settings:', error);
        setLoading(false);
      }
    );

    return () => {
      window.removeEventListener('popstate', syncRouteFromLocation);
      window.removeEventListener('hashchange', syncRouteFromLocation);
      unsub();
    };
  }, []);

  const theme = getBrandTheme(settings);

  // Sync theme variables whenever settings change
  useEffect(() => {
    if (settings) {
      if (settings.brandName) {
        document.title =
          route === 'kds'
            ? `${settings.brandName} · Kitchen Display`
            : route === 'cashier'
              ? `${settings.brandName} · Cashier POS`
              : route === 'mobile_pickup'
                ? `${settings.brandName} · Mobile Pickup`
                : `${settings.brandName} · Self-Service Kiosk`;
      }
      const root = document.documentElement.style;
      root.setProperty('--primary-color', theme.primary);
      root.setProperty('--button-color', theme.buttonBg);
      root.setProperty('--primary-border', theme.primaryBorder);
      root.setProperty('--glass-color', theme.cardBg);
      root.setProperty('--surface-color', theme.surfaceBg);
      root.setProperty('--text-color', theme.text);
      root.setProperty('--category-color', theme.categoryText);
      root.setProperty('--brand-color', theme.brandText);
      root.setProperty('--price-color', theme.price);
      root.setProperty('--details-color', theme.details);

      // Sync mobile browser top status bar & bottom navigation bar to the configured Button Color
      const mobileBarColor = theme.buttonBg;

      // In mobile pickup mode, tint html background with mobileBarColor so Android Chrome / iOS bottom navigation bar
      // and safe-area match the configured Button Color (fixed background image still covers the full viewport above it)
      document.documentElement.style.backgroundColor =
        route === 'mobile_pickup' ? mobileBarColor : theme.surfaceBg;
      document.body.style.backgroundColor = 'transparent';

      const themeColorMeta = document.getElementById('theme-color') || document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', mobileBarColor);
      }

      const navButtonMeta =
        document.getElementById('navbutton-color') ||
        document.querySelector('meta[name="msapplication-navbutton-color"]');
      if (navButtonMeta) {
        navButtonMeta.setAttribute('content', mobileBarColor);
      }

      const appleStatusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
      if (appleStatusMeta) {
        appleStatusMeta.setAttribute('content', theme.isDark ? 'black-translucent' : 'default');
      }

      // Dynamically update the Web App Manifest theme_color & background_color so Android Chrome / Samsung Internet
      // top & bottom bars and installed PWA chrome always match the brand's button color
      const manifestLink = document.getElementById('manifest-link') as HTMLLinkElement | null;
      let blobUrl: string | null = null;
      if (manifestLink && typeof window !== 'undefined') {
        const origin = window.location.origin;
        const brandTitle = settings.brandName || 'Easy kioski Black';
        const dynamicManifest = {
          id: '/order',
          name: brandTitle,
          short_name: brandTitle,
          description: `${brandTitle} — Self-Service Kiosk & Mobile Pickup`,
          start_url: `${origin}/order`,
          scope: `${origin}/`,
          display: 'standalone',
          orientation: 'portrait-primary',
          background_color: mobileBarColor,
          theme_color: mobileBarColor,
          icons: [
            { src: `${origin}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `${origin}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: `${origin}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            { src: `${origin}/pwa-easy-kioski.webp`, sizes: '512x512', type: 'image/webp', purpose: 'any' },
          ],
        };
        const blob = new Blob([JSON.stringify(dynamicManifest)], { type: 'application/manifest+json' });
        blobUrl = URL.createObjectURL(blob);
        manifestLink.setAttribute('href', blobUrl);
      }

      return () => {
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
        }
      };
    }
  }, [
    route,
    settings?.brandName,
    theme.isDark,
    theme.primary,
    theme.buttonBg,
    theme.primaryBorder,
    theme.cardBg,
    theme.surfaceBg,
    theme.text,
    theme.categoryText,
    theme.brandText,
    theme.price,
    theme.details,
  ]);

  if (loading) {
    return (
      <div
        className="min-h-screen w-full flex items-center justify-center"
        style={{ backgroundColor: theme.surfaceBg }}
      >
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-12 h-12 border-4 border-t-transparent rounded-full animate-spin"
            style={{ borderColor: theme.primary, borderTopColor: 'transparent' }}
          />
          <p className="font-medium" style={{ color: theme.primary }}>Loading...</p>
        </div>
      </div>
    );
  }

  const activeTotemProfile = resolveActiveDisplayProfile('totem', settings);
  const activeCashierProfile = resolveActiveDisplayProfile('cashier', settings);
  const activeKdsProfile = resolveActiveDisplayProfile('kds', settings);

  const renderFullscreenExitLockModal = () => {
    if (!totemExitLocked || !isProtectedFullscreenRoute(route)) return null;
    const screenTitle =
      route === 'kds'
        ? 'Cozinha (KDS) Protegida'
        : route === 'cashier'
          ? 'Caixa / Balcão Protegido'
          : 'Totem Protegido';
    const screenSubtitle =
      route === 'kds'
        ? 'Digite a senha do Painel Admin para sair da Tela Cheia da Cozinha, ou toque abaixo para voltar.'
        : route === 'cashier'
          ? 'Digite a senha do Painel Admin para sair da Tela Cheia do Caixa, ou toque abaixo para voltar.'
          : 'Digite a senha do Painel Admin para sair da Tela Cheia, ou toque abaixo para voltar ao Totem.';

    return (
      <div className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl border border-stone-200 space-y-5 text-center">
          <div
            className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center shadow-lg"
            style={{ backgroundColor: theme.buttonBg, color: theme.buttonContrast }}
          >
            <Lock size={30} />
          </div>
          <div className="space-y-1">
            <h2 className="font-serif font-black text-2xl text-stone-900">
              {screenTitle}
            </h2>
            <p className="text-xs text-stone-600 font-medium">
              {screenSubtitle}
            </p>
          </div>
          <form onSubmit={handleTotemExitUnlock} className="space-y-3">
            <input
              type="password"
              autoFocus
              value={totemExitPasswordInput}
              onChange={(e) => setTotemExitPasswordInput(e.target.value)}
              placeholder="Senha do Painel Admin"
              className="w-full px-4 py-3.5 rounded-2xl border border-stone-300 text-base text-center font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/20"
            />
            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl font-black text-sm text-white shadow-md cursor-pointer hover:brightness-110"
              style={{ backgroundColor: '#1C1917' }}
            >
              Liberar Saída da Tela Cheia
            </button>
          </form>
          <button
            type="button"
            onClick={handleEnterTotemFullscreen}
            className="w-full py-3.5 rounded-2xl font-black text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer hover:brightness-110"
            style={{ backgroundColor: theme.buttonBg, color: theme.buttonContrast }}
          >
            <Maximize2 size={16} />
            <span>Voltar para Tela Cheia</span>
          </button>
        </div>
      </div>
    );
  };

  if (route === 'kds') {
    return (
      <ErrorBoundary>
        <Toaster position="top-center" richColors />
        <KDSView
          settings={settings}
          displayProfile={activeKdsProfile}
          onExitToKiosk={() => navigateTo('kiosk', false)}
          onOpenAdmin={() => navigateTo('admin', adminUnlockedFromSecret)}
        />
        {renderFullscreenExitLockModal()}
      </ErrorBoundary>
    );
  }

  if (route === 'cashier') {
    return (
      <ErrorBoundary>
        <div className="relative isolate min-h-screen w-full overflow-x-clip">
          <Toaster position="top-center" richColors />
          {theme.isDark && (
            <>
              <div
                className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat scale-[1.01] pointer-events-none"
                style={{
                  backgroundImage: `url("${settings?.backgroundImage || 'https://i.ibb.co/X0vYy7L/cakes.png'}")`,
                }}
              />
              <div
                className="fixed inset-0 z-[1] pointer-events-none transition-all duration-500"
                style={{
                  background: theme.overlayVignette,
                  backdropFilter: theme.overlayBlur,
                  WebkitBackdropFilter: theme.overlayBlur,
                }}
              />
            </>
          )}
          <div className="relative z-[2] min-h-screen">
            <CashierView
              settings={settings}
              displayProfile={activeCashierProfile}
              initialUnlocked={adminUnlockedFromSecret}
              onExitToKiosk={() => navigateTo('kiosk', false)}
              onOpenAdmin={() => navigateTo('admin', true)}
              onOpenKDS={() => navigateTo('kds', true)}
            />
          </div>
          {renderFullscreenExitLockModal()}
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="relative isolate min-h-screen w-full overflow-x-clip">
        <Toaster position="top-center" richColors />
        {/* Background Image */}
        <div
          className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat scale-[1.01] pointer-events-none"
          style={{
            backgroundImage: `url("${settings?.backgroundImage || 'https://i.ibb.co/X0vYy7L/cakes.png'}")`,
          }}
        />

        {/* Glass / Atmospheric Vignette Overlay */}
        <div
          className="fixed inset-0 z-[1] pointer-events-none transition-all duration-500"
          style={{
            background: theme.isDark ? theme.overlayVignette : theme.glassOverlay,
            backdropFilter: theme.overlayBlur,
            WebkitBackdropFilter: theme.overlayBlur,
          }}
        />

        {/* Content */}
        <div className="relative z-[2] flex flex-col min-h-screen">
          {route === 'admin' ? (
            <Admin
              settings={settings}
              setSettings={setSettings}
              setIsAdmin={(val) => {
                const next = typeof val === 'function' ? val(route === 'admin') : val;
                navigateTo(next ? 'admin' : 'kiosk', false);
              }}
              initialUnlocked={adminUnlockedFromSecret}
              onOpenKDS={() => navigateTo('kds', true)}
              onOpenCashier={() => navigateTo('cashier', true)}
            />
          ) : (
            <div className="w-full max-w-full">
              <Menu
                mode={route === 'mobile_pickup' ? 'mobile_pickup' : 'totem'}
                displayProfile={route === 'kiosk' ? activeTotemProfile : null}
                settings={{
                  ...settings,
                  language: settings.language || 'en',
                  currency: settings.currency || 'USD',
                }}
                onScreenChange={setActiveScreen}
                onSecretLogoUnlock={route === 'kiosk' ? () => setSecretModalOpen(true) : undefined}
              />
              <Footer
                settings={settings}
                hideActionButtons={activeScreen !== 'menu'}
                disableExternalLinks={route === 'kiosk'}
              />
            </div>
          )}
        </div>

        {/* Discreet 1-click Fullscreen Button — Totem / Kiosk mode ONLY (hides automatically once in fullscreen; ESC exits) */}
        {route === 'kiosk' && !isFullscreen && !totemExitLocked && (
          <button
            type="button"
            onClick={handleEnterTotemFullscreen}
            title="Expandir para Tela Cheia (ESC para sair)"
            className="fixed top-4 left-4 z-40 min-h-[38px] px-3 py-1.5 rounded-full backdrop-blur-md border shadow-sm flex items-center gap-1.5 text-[11px] font-bold tracking-wide transition-all cursor-pointer opacity-75 hover:opacity-100 active:scale-95"
            style={{
              backgroundColor: theme.pillBg,
              borderColor: theme.primaryBorder,
              color: theme.text,
            }}
          >
            <Maximize2 size={14} />
            <span className="hidden sm:inline">Tela Cheia</span>
          </button>
        )}

        {/* Fullscreen Exit Security Lock Modal — Totem, Kitchen & Cashier */}
        {renderFullscreenExitLockModal()}

        {/* Full-screen Totem Screensaver (Totem / Kiosk route ONLY) */}
        <TotemScreensaverOverlay
          settings={settings}
          language={(settings.language === 'es' || settings.language === 'pt' ? settings.language : 'en')}
          enabled={route === 'kiosk' && !secretModalOpen && !totemExitLocked}
        />

        {/* Edge-to-edge bottom safe-area tint in Mobile Pickup mode so bottom system bar matches Button Color */}
        {route === 'mobile_pickup' && (
          <div
            aria-hidden="true"
            className="fixed bottom-0 inset-x-0 z-50 pointer-events-none"
            style={{
              height: 'env(safe-area-inset-bottom, 0px)',
              backgroundColor: theme.buttonBg,
            }}
          />
        )}

        {/* Secret 5-Tap Admin, KDS & Cashier Access Modal */}
        <SecretAdminModal
          isOpen={secretModalOpen}
          onClose={() => setSecretModalOpen(false)}
          settings={settings}
          onEnterAdmin={() => navigateTo('admin', true)}
          onEnterKDS={() => navigateTo('kds', true)}
          onEnterCashier={() => navigateTo('cashier', true)}
        />
      </div>
    </ErrorBoundary>
  );
}
