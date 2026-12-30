import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  FileBarChart2,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  Lock,
  Menu,
  Moon,
  PiggyBank,
  Plus,
  Repeat,
  Settings,
  Sun,
  TrendingUp,
  Wallet,
  X,
  HandCoins,
} from 'lucide-react';
import type { AppView } from '../../domain/types';
import { useFinance } from '../../application/FinanceContext';

export interface NavItem {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Inicio', icon: LayoutDashboard },
  { id: 'transactions', label: 'Movimientos', shortLabel: 'Movim.', icon: ListOrdered },
  { id: 'accounts', label: 'Cuentas', shortLabel: 'Cuentas', icon: Wallet },
  { id: 'transfers', label: 'Transferencias', shortLabel: 'Transf.', icon: ArrowLeftRight },
  { id: 'budgets', label: 'Presupuestos', shortLabel: 'Presup.', icon: PiggyBank },
  { id: 'savings', label: 'Ahorros y objetivos', shortLabel: 'Ahorros', icon: Landmark },
  { id: 'debts', label: 'Deudas y préstamos', shortLabel: 'Deudas', icon: HandCoins },
  { id: 'investments', label: 'Inversiones', shortLabel: 'Invers.', icon: TrendingUp },
  { id: 'recurring', label: 'Recurrentes', shortLabel: 'Recurr.', icon: Repeat },
  { id: 'calendar', label: 'Calendario', shortLabel: 'Calend.', icon: Calendar },
  { id: 'reports', label: 'Informes', shortLabel: 'Informes', icon: FileBarChart2 },
  { id: 'settings', label: 'Configuración', shortLabel: 'Config.', icon: Settings },
];

export const DesktopSidebar: React.FC = () => {
  const { activeView, setActiveView, state, updateSettings, lockApp } = useFinance();
  const pendingRecurring = state.recurringRules.filter(
    (r) => r.isActive && r.nextDueDate <= new Date().toISOString().slice(0, 10)
  ).length;
  const openConflicts = state.syncConflicts.filter((c) => c.status === 'open').length;

  return (
    <aside
      aria-label="Navegación principal"
      className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 h-screen sticky top-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="h-16 flex items-center gap-3 px-5 border-b border-[var(--border-subtle)]">
        <div className="w-8 h-8 rounded-lg bg-[var(--accent-primary-soft)] flex items-center justify-center text-[var(--accent-primary)] font-bold text-sm shrink-0">
          FC
        </div>
        <span className="text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
          FinanCore
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const count =
            item.id === 'recurring'
              ? pendingRecurring
              : item.id === 'settings'
                ? openConflicts
                : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="text-[11px] num text-[var(--color-warning)] font-semibold shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
          }
          aria-label="Cambiar tema claro u oscuro"
          className="flex-1 h-9 px-3 flex items-center justify-center gap-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
        >
          {state.settings.theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" />
              <span>Claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" />
              <span>Oscuro</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={lockApp}
          aria-label="Bloquear aplicación"
          title="Bloquear sesión"
          className="h-9 w-9 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"
        >
          <Lock className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};

export const TopBar: React.FC = () => {
  const { activeView, state, setBaseCurrency, setQuickAddMode, updateSettings } = useFinance();
  const currentNav = NAV_ITEMS.find((n) => n.id === activeView);

  return (
    <header className="no-print sticky top-0 z-30 h-14 lg:h-16 px-4 lg:px-7 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
      <div className="flex items-center gap-3 min-w-0">
        <span className="lg:hidden text-sm font-bold text-[var(--accent-primary)] shrink-0">
          FinanCore
        </span>
        <span className="lg:hidden text-[var(--border-strong)] shrink-0" aria-hidden="true">
          /
        </span>
        <h1 className="text-base lg:text-lg font-semibold text-[var(--text-primary)] truncate">
          {currentNav?.label ?? 'FinanCore'}
        </h1>
      </div>

      <div className="flex items-center gap-2 lg:gap-3 shrink-0">
        <label htmlFor="global-base-currency" className="sr-only">
          Moneda base
        </label>
        <select
          id="global-base-currency"
          value={state.settings.baseCurrency}
          onChange={(e) => setBaseCurrency(e.target.value)}
          className="h-9 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] num"
        >
          {state.currencies
            .filter((c) => c.isActive)
            .map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
        </select>

        <button
          type="button"
          onClick={() =>
            updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
          }
          aria-label="Alternar tema"
          className="lg:hidden h-9 w-9 flex items-center justify-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
        >
          {state.settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setQuickAddMode('expense')}
          className="hidden sm:inline-flex h-9 px-4 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo registro</span>
        </button>
      </div>
    </header>
  );
};

export const MobileNav: React.FC = () => {
  const { activeView, setActiveView, setQuickAddMode } = useFinance();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const primaryTabs: NavItem[] = [
    NAV_ITEMS[0], // Inicio
    NAV_ITEMS[1], // Movimientos
    NAV_ITEMS[2], // Cuentas
    NAV_ITEMS[4], // Presupuestos
  ];

  const moreItems = NAV_ITEMS.filter(
    (n) => !primaryTabs.some((p) => p.id === n.id)
  );

  return (
    <>
      {/* Mobile Quick Add FAB */}
      <button
        type="button"
        onClick={() => setQuickAddMode('expense')}
        aria-label="Registro rápido"
        className="no-print sm:hidden fixed right-4 bottom-20 z-40 h-12 w-12 rounded-full bg-[var(--accent-primary)] text-[#071019] shadow-lg flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus className="w-5 h-5" />
      </button>

      {/* Bottom Tab Bar (56px height keeps mobile sticky <= 15% of 844px) */}
      <nav
        aria-label="Navegación móvil"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md"
      >
        {primaryTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors ${
                isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Más módulos"
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors ${
            moreItems.some((m) => m.id === activeView)
              ? 'text-[var(--accent-primary)]'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <Menu className="w-4 h-4" />
          <span>Más</span>
        </button>
      </nav>

      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/60 flex items-end"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full rounded-t-2xl surface-card p-4 pb-7 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Todos los módulos
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="p-2 text-[var(--text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`flex items-center gap-2.5 px-3 py-3 rounded-lg text-sm font-medium text-left transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
