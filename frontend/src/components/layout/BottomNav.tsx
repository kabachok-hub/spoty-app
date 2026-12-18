import React, { useLayoutEffect, useRef } from 'react';
import { Home, Search, Library, TrendingUp } from 'lucide-react';
import { useTelegram } from '../../hooks/useTelegram';
import { useSettingsStore } from '../../store/settingsStore';
import { useCustomizationStore } from '../../store/customizationStore';
import { usePlayerStore } from '../../store/playerStore';
import '../../platform/mobile-ui.css';

export type TabType = 'home' | 'search' | 'library' | 'charts';

interface BottomNavProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onChangeTab }) => {
  const { haptic } = useTelegram();
  const t = useSettingsStore((state) => state.t);
  const english = useSettingsStore((state) => state.language === 'en');
  const navStyle = useCustomizationStore((state) => state.navStyle);
  const isFullscreen = usePlayerStore((state) => state.isFullscreen);
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const measure = () => {
      const bounds = nav.getBoundingClientRect();
      if (bounds.height === 0) root.style.removeProperty('--mobile-nav-offset');
      else root.style.setProperty('--mobile-nav-offset', `${Math.ceil(window.innerHeight - bounds.top)}px`);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(nav);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--mobile-nav-offset');
    };
  }, [navStyle, isFullscreen]);

  if (isFullscreen) return null;

  const handleTabClick = (tab: TabType) => {
    if (tab !== activeTab) {
      haptic.selection();
      onChangeTab(tab);
    }
  };

  const navItems = [
    { id: 'home' as TabType, label: t('home'), icon: Home },
    { id: 'search' as TabType, label: t('search'), icon: Search },
    { id: 'charts' as TabType, label: english ? 'Charts' : 'Чарты', icon: TrendingUp },
    { id: 'library' as TabType, label: t('library'), icon: Library },
  ];

  return (
    <nav ref={navRef} className="spoty-mobile-nav md:hidden fixed z-30" data-nav-style={navStyle}
      aria-label={english ? 'Main navigation' : 'Главная навигация'}>
      <div className="spoty-mobile-nav-items">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} onClick={() => handleTabClick(id)}
            aria-label={label} aria-current={id === activeTab ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};
