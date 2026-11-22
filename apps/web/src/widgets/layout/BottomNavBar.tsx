import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../shared/i18n';
import {
  BOTTOM_NAV_ITEMS,
  isNavItemActive,
} from '../../shared/constants/navigation';

export const BottomNavBar: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();

  return (
    <nav className="bottom-navbar" aria-label={t('sidebar.bottomNavAria')}>
      {BOTTOM_NAV_ITEMS.map((item) => {
        const active = isNavItemActive(item, location.pathname, location.search);
        const label = t(item.labelKey, { defaultValue: item.defaultLabel });

        return (
          <Link
            key={item.id}
            to={item.path}
            aria-current={active ? 'page' : undefined}
            className={`bottom-tab-item ${active ? 'active' : ''}`}
          >
            <span
              className={`material-symbols-outlined bottom-tab-icon ${
                active ? 'filled' : ''
              }`}
              aria-hidden="true"
            >
              {item.icon}
            </span>
            <span className="bottom-tab-label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
};
