import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../shared/i18n';
import {
  QUICK_ADD_ITEMS,
  SPACE_NAV_ITEMS,
  TOOL_NAV_ITEMS,
  isNavItemActive,
  type V2NavItem,
} from '../../shared/constants/navigation';

export const SideNavBar: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [tabletExpanded, setTabletExpanded] = useState(false);
  const quickAddContainerRef = useRef<HTMLDivElement>(null);
  const quickAddButtonRef = useRef<HTMLButtonElement>(null);
  const quickAddMenuId = useId();

  useEffect(() => {
    setQuickAddOpen(false);
    setTabletExpanded(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!quickAddOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        quickAddContainerRef.current &&
        !quickAddContainerRef.current.contains(event.target as Node)
      ) {
        setQuickAddOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQuickAddOpen(false);
        quickAddButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [quickAddOpen]);

  const renderNavLink = (item: V2NavItem) => {
    const active = isNavItemActive(item, location.pathname, location.search);
    const label = t(item.labelKey, { defaultValue: item.defaultLabel });

    return (
      <Link
        key={item.id}
        to={item.path}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={`nav-tab-item ${active ? 'active' : ''}`}
      >
        <span
          className="material-symbols-outlined nav-tab-icon"
          aria-hidden="true"
        >
          {item.icon}
        </span>
        <span className="nav-tab-label">{label}</span>
      </Link>
    );
  };

  return (
    <aside
      className={`side-navbar ${tabletExpanded ? 'tablet-expanded' : ''}`}
      aria-label={t('sidebar.ariaLabel')}
    >
      {/* 1. Brand Header (my-space v2) */}
      <div className="sidebar-header">
        <Link to="/" className="brand-wrapper" aria-label="my-space 홈으로 이동">
          <div className="brand-avatar" aria-hidden="true">
            <span className="material-symbols-outlined">layers</span>
          </div>
          <div className="brand-title-group">
            <div className="brand-title-row">
              <span className="brand-title">my-space</span>
              <span className="brand-version-chip">v2</span>
            </div>
            <span className="brand-subtitle">
              {t('sidebar.brandSubtitle')}
            </span>
          </div>
        </Link>

        <button
          type="button"
          className="sidebar-tablet-toggle"
          onClick={() => setTabletExpanded((prev) => !prev)}
          aria-expanded={tabletExpanded}
          aria-label={
            tabletExpanded
              ? t('sidebar.toggleCollapseAria')
              : t('sidebar.toggleExpandAria')
          }
          title={
            tabletExpanded
              ? t('sidebar.toggleCollapseAria')
              : t('sidebar.toggleExpandAria')
          }
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            {tabletExpanded ? 'chevron_left' : 'chevron_right'}
          </span>
        </button>
      </div>

      {/* 2. Quick Add CTA + Popover */}
      <div className="sidebar-quick-add" ref={quickAddContainerRef}>
        <button
          ref={quickAddButtonRef}
          type="button"
          className="quick-add-btn"
          onClick={() => setQuickAddOpen((prev) => !prev)}
          aria-expanded={quickAddOpen}
          aria-haspopup="menu"
          aria-controls={quickAddMenuId}
          aria-label={t('sidebar.quickAddAria')}
        >
          <span
            className="material-symbols-outlined quick-add-icon"
            aria-hidden="true"
          >
            add
          </span>
          <span className="quick-add-label">{t('sidebar.quickAddBtn')}</span>
        </button>

        {quickAddOpen && (
          <div
            id={quickAddMenuId}
            className="quick-add-popover"
            role="menu"
            aria-label={t('sidebar.quickAddMenuAria')}
          >
            {QUICK_ADD_ITEMS.map((item) => {
              const label = t(item.labelKey, {
                defaultValue: item.defaultLabel,
              });
              return (
                <Link
                  key={item.id}
                  to={item.path}
                  role="menuitem"
                  className="quick-add-menu-item"
                  onClick={() => setQuickAddOpen(false)}
                >
                  <span
                    className="material-symbols-outlined quick-add-item-icon"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Two-Tier Navigation: Spaces & Tools */}
      <nav className="sidebar-nav-section">
        <div className="nav-section-group">
          <div className="nav-section-header">
            <span className="nav-section-title">
              {t('sidebar.sectionSpaces')}
            </span>
          </div>
          <div className="nav-section-list">
            {SPACE_NAV_ITEMS.map(renderNavLink)}
          </div>
        </div>

        <div className="nav-section-divider" />

        <div className="nav-section-group">
          <div className="nav-section-header">
            <span className="nav-section-title">
              {t('sidebar.sectionTools')}
            </span>
            <Link to="/tools" className="nav-section-all-link">
              {t('sidebar.viewAllTools')}
            </Link>
          </div>
          <div className="nav-section-list">
            {TOOL_NAV_ITEMS.map(renderNavLink)}
          </div>
        </div>
      </nav>
    </aside>
  );
};
