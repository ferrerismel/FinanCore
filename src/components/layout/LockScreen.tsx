import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';

export const LockScreen: React.FC = () => {
  const { unlockWithPin, state } = useFinance();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError('Ingrese su PIN o contraseña.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await unlockWithPin(pin);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Acceso denegado.');
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl surface-card p-6 space-y-5"
      >
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-11 h-11 rounded-lg surface-elevated flex items-center justify-center text-[var(--accent-primary)]">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            FinanCore
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Sesión bloqueada · {state.settings.ownerName}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="unlock-pin"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            PIN o contraseña local
          </label>
          <input
            id="unlock-pin"
            type="password"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Ingrese su clave"
            className="w-full h-11 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm num focus:border-[var(--accent-primary)] outline-none"
          />
          {error && (
            <p className="text-xs text-[var(--color-expense)] pt-1">{error}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full h-11 rounded-lg bg-[var(--accent-primary)] text-[#071019] font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition-opacity"
        >
          {busy ? 'Verificando…' : 'Desbloquear'}
        </button>

        <p className="text-[11px] text-center text-[var(--text-muted)]">
          Verificación local con hash PBKDF2-SHA256. No se envía ningún dato a la red.
        </p>
      </form>
    </div>
  );
};
