import React from 'react';
import { FinanceProvider, useFinance } from './application/FinanceContext';
import { DesktopSidebar, MobileNav, TopBar } from './components/layout/Navigation';
import { LockScreen } from './components/layout/LockScreen';
import { QuickModals } from './components/modals/QuickModals';
import { ToastContainer } from './components/ui/ToastContainer';
import { DashboardView } from './components/views/DashboardView';
import { TransactionsView } from './components/views/TransactionsView';
import { AccountsView } from './components/views/AccountsView';
import { TransfersView } from './components/views/TransfersView';
import { BudgetsView } from './components/views/BudgetsView';
import { SavingsView } from './components/views/SavingsView';
import { DebtsView } from './components/views/DebtsView';
import { InvestmentsView } from './components/views/InvestmentsView';
import { RecurringView } from './components/views/RecurringView';
import { CalendarView } from './components/views/CalendarView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';

const FinanCoreShell: React.FC = () => {
  const { activeView, isLoaded, isLocked } = useFinance();

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        Cargando libro contable local…
      </div>
    );
  }

  if (isLocked) {
    return (
      <>
        <LockScreen />
        <ToastContainer />
      </>
    );
  }

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'transactions':
        return <TransactionsView />;
      case 'accounts':
        return <AccountsView />;
      case 'transfers':
        return <TransfersView />;
      case 'budgets':
        return <BudgetsView />;
      case 'savings':
        return <SavingsView />;
      case 'debts':
        return <DebtsView />;
      case 'investments':
        return <InvestmentsView />;
      case 'recurring':
        return <RecurringView />;
      case 'calendar':
        return <CalendarView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <DesktopSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar />
        <main className="flex-1 px-4 py-5 lg:px-7 lg:py-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {renderView()}
        </main>
      </div>
      <MobileNav />
      <QuickModals />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <FinanceProvider>
      <FinanCoreShell />
    </FinanceProvider>
  );
}
