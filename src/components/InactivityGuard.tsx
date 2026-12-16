import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, RotateCcw } from 'lucide-react';
import { getKioskDict, KioskLanguage } from '../utils/kioskI18n';
import { getContrastText } from '../utils/orderUtils';
import { getBrandTheme } from '../utils/brandTheme';

interface InactivityGuardProps {
  enabled: boolean; // Active when past intro OR cart has items OR a modal is open
  timeoutSeconds?: number; // Default 45s
  countdownSeconds?: number; // Default 10s
  primaryColor?: string;
  buttonColor?: string;
  glassColor?: string;
  textColor?: string;
  darkMode?: boolean;
  language: KioskLanguage;
  onResetKiosk: () => void;
}

export const InactivityGuard: React.FC<InactivityGuardProps> = ({
  enabled,
  timeoutSeconds = 45,
  countdownSeconds = 10,
  primaryColor = '#865d39',
  buttonColor,
  glassColor = '#ffffff',
  textColor = '#000000',
  darkMode = false,
  language,
  onResetKiosk,
}) => {
  const t = getKioskDict(language);
  const theme = getBrandTheme({ primaryColor, buttonColor, glassColor, textColor, darkMode });
  const [showPrompt, setShowPrompt] = useState(false);
  const [remaining, setRemaining] = useState(countdownSeconds);

  const idleTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const showPromptRef = useRef(false);

  useEffect(() => {
    showPromptRef.current = showPrompt;
  }, [showPrompt]);

  const clearTimers = () => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  const startIdleTimer = () => {
    clearTimers();
    if (!enabled) return;

    const safeTimeoutMs = Math.max(15, timeoutSeconds) * 1000;
    idleTimerRef.current = window.setTimeout(() => {
      setShowPrompt(true);
      setRemaining(countdownSeconds);
    }, safeTimeoutMs);
  };

  useEffect(() => {
    if (!enabled) {
      clearTimers();
      setShowPrompt(false);
      return;
    }

    startIdleTimer();

    const handleUserActivity = () => {
      // Do not dismiss the countdown prompt passively on mousemove; require explicit button tap
      if (!showPromptRef.current) {
        startIdleTimer();
      }
    };

    const windowEvents: (keyof WindowEventMap)[] = ['pointerdown', 'touchstart', 'keydown', 'wheel'];
    windowEvents.forEach((evt) => window.addEventListener(evt, handleUserActivity, { passive: true }));
    // Capture scroll events from both window and scrollable modal containers
    document.addEventListener('scroll', handleUserActivity, { passive: true, capture: true });

    return () => {
      clearTimers();
      windowEvents.forEach((evt) => window.removeEventListener(evt, handleUserActivity));
      document.removeEventListener('scroll', handleUserActivity, true);
    };
  }, [enabled, timeoutSeconds, countdownSeconds]);

  useEffect(() => {
    if (!showPrompt) return;

    countdownIntervalRef.current = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearTimers();
          setShowPrompt(false);
          onResetKiosk();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownIntervalRef.current) {
        window.clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
    };
  }, [showPrompt, onResetKiosk]);

  const handleKeepOrdering = () => {
    setShowPrompt(false);
    setRemaining(countdownSeconds);
    startIdleTimer();
  };

  const handleStartOver = () => {
    clearTimers();
    setShowPrompt(false);
    onResetKiosk();
  };

  // Guaranteed crisp contrast for both Dark Mode and Light Mode
  const isDark = theme.isDark;
  const modalSurfaceBg = isDark ? 'rgba(20, 16, 14, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  const modalBorderColor = isDark ? 'rgba(255, 245, 230, 0.24)' : 'rgba(28, 25, 23, 0.14)';
  const circleBg = isDark ? 'rgba(255, 255, 255, 0.09)' : '#f5f2ed';
  const circleBorder = isDark ? 'rgba(255, 245, 230, 0.22)' : 'rgba(28, 25, 23, 0.12)';
  const circleTextColor = isDark
    ? '#ffffff'
    : getContrastText(theme.buttonBg) === '#000000'
      ? '#532e18'
      : theme.buttonBg;
  const titleColor = isDark ? '#f8f5f0' : '#1c1917';
  const descColor = isDark ? 'rgba(248, 245, 240, 0.84)' : '#44403c';
  const secondaryBtnBg = isDark ? 'rgba(255, 255, 255, 0.11)' : '#f5f5f4';
  const secondaryBtnBorder = isDark ? 'rgba(255, 245, 230, 0.28)' : 'rgba(28, 25, 23, 0.18)';
  const secondaryBtnText = isDark ? '#f8f5f0' : '#1c1917';

  return (
    <AnimatePresence>
      {showPrompt && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/65 backdrop-blur-md"
          />

          <motion.div
            initial={{ scale: 0.92, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="relative w-full max-w-md totem-modal-enlarged backdrop-blur-2xl rounded-[32px] p-8 shadow-2xl border text-center space-y-6"
            style={{
              backgroundColor: modalSurfaceBg,
              borderColor: modalBorderColor,
              color: titleColor,
              '--totem-base-max-w': '28rem',
            } as React.CSSProperties}
          >
            <div
              className="mx-auto w-20 h-20 rounded-full shadow-inner border flex flex-col items-center justify-center"
              style={{
                backgroundColor: circleBg,
                borderColor: circleBorder,
              }}
            >
              <Clock size={18} style={{ color: circleTextColor }} />
              <span
                className="text-3xl font-serif font-black tabular-nums leading-none mt-0.5"
                style={{ color: circleTextColor }}
              >
                {remaining}
              </span>
            </div>

            <div className="space-y-2">
              <h2
                className="text-2xl sm:text-3xl font-serif font-extrabold"
                style={{ color: titleColor }}
              >
                {t.stillOrderingTitle}
              </h2>
              <p className="text-sm font-medium leading-relaxed" style={{ color: descColor }}>
                {t.stillOrderingDesc}
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleKeepOrdering}
                className="w-full min-h-[56px] rounded-2xl font-bold text-base shadow-xl active:scale-[0.98] transition-all cursor-pointer hover:brightness-110"
                style={{ backgroundColor: theme.buttonBg, color: theme.buttonContrast }}
              >
                {t.keepOrderingBtn}
              </button>

              <button
                type="button"
                onClick={handleStartOver}
                className="w-full min-h-[48px] rounded-2xl border font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer hover:brightness-110"
                style={{
                  backgroundColor: secondaryBtnBg,
                  borderColor: secondaryBtnBorder,
                  color: secondaryBtnText,
                }}
              >
                <RotateCcw size={15} />
                <span>{t.startOverBtn}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
