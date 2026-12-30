import React, { useRef, useState } from 'react';
import { Download, Lock, RefreshCw, Shield, Upload } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { exportFullJSON } from '../../infrastructure/exports';
import type { EncryptedBackupEnvelope } from '../../infrastructure/crypto';
import type { SyncPackage } from '../../domain/types';
import { todayISO } from '../../domain/money';

type SettingsTab = 'general' | 'currencies' | 'security' | 'backups' | 'audit';

export const SettingsView: React.FC = () => {
  const {
    state,
    updateSettings,
    setBaseCurrency,
    addCurrency,
    addExchangeRate,
    enablePinLock,
    disablePinLock,
    lockApp,
    buildEncryptedBackup,
    restoreEncryptedBackup,
    restorePlainBackup,
    exportSyncDelta,
    importSyncDelta,
    resolveConflict,
    resetAllData,
    notify,
  } = useFinance();

  const [tab, setTab] = useState<SettingsTab>('general');

  // Currency form
  const [newCurCode, setNewCurCode] = useState('');
  const [newCurName, setNewCurName] = useState('');
  const [newCurSymbol, setNewCurSymbol] = useState('$');
  const [newCurDec, setNewCurDec] = useState('2');

  // Rate form
  const [rateFrom, setRateFrom] = useState('EUR');
  const [rateTo, setRateTo] = useState('USD');
  const [rateValue, setRateValue] = useState('');
  const [rateDate, setRateDate] = useState(todayISO());
  const [rateSource, setRateSource] = useState('Registro manual');

  // Security form
  const [pinInput, setPinInput] = useState('');
  const [autoLockMin, setAutoLockMin] = useState(String(state.settings.security.autoLockMinutes));

  // Backup / Sync forms
  const [backupPass, setBackupPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const backupFileRef = useRef<HTMLInputElement>(null);
  const syncFileRef = useRef<HTMLInputElement>(null);

  const handleAddCurrency = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      addCurrency({
        code: newCurCode,
        name: newCurName,
        symbol: newCurSymbol || newCurCode,
        decimals: Math.max(0, Math.min(8, Number(newCurDec) || 2)),
      });
      setNewCurCode('');
      setNewCurName('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al añadir moneda.', 'error');
    }
  };

  const handleAddRate = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      addExchangeRate({
        fromCurrency: rateFrom,
        toCurrency: rateTo,
        rate: rateValue,
        effectiveDate: rateDate,
        source: rateSource,
      });
      setRateValue('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al guardar tasa.', 'error');
    }
  };

  const handleEnablePin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await enablePinLock(pinInput, Math.max(1, Number(autoLockMin) || 15));
      setPinInput('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al activar PIN.', 'error');
    }
  };

  const handleEncryptedBackup = async () => {
    try {
      const env = await buildEncryptedBackup(backupPass);
      exportFullJSON(env, `FinanCore_Respaldo_Cifrado_${todayISO()}.json`);
      setBackupPass('');
      notify('Respaldo cifrado AES-256-GCM descargado.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Ingrese una contraseña mínima de 4 caracteres.', 'error');
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed.format === 'financore-encrypted-backup') {
        await restoreEncryptedBackup(parsed as unknown as EncryptedBackupEnvelope, restorePass);
      } else {
        restorePlainBackup(parsed as unknown as typeof state);
      }
      setRestorePass('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo restaurar el respaldo.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportSync = () => {
    const pkg = exportSyncDelta();
    exportFullJSON(pkg, `FinanCore_SyncDelta_${todayISO()}.json`);
    notify('Paquete de sincronización local exportado con checksum.');
  };

  const handleImportSync = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const pkg = JSON.parse(text) as SyncPackage;
      importSyncDelta(pkg);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al importar paquete.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const openConflicts = state.syncConflicts.filter((c) => c.status === 'open');

  return (
    <div className="space-y-5">
      {/* Segmented Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] w-fit max-w-full overflow-x-auto">
        {(
          [
            ['general', 'General'],
            ['currencies', 'Monedas y tasas'],
            ['security', 'Seguridad'],
            ['backups', 'Respaldos y sincronización'],
            ['audit', 'Auditoría'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
            {id === 'backups' && openConflicts.length > 0 ? ` (${openConflicts.length})` : ''}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <div className="surface-card rounded-xl p-6 space-y-5 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="st-owner" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Propietario</label>
              <input
                id="st-owner"
                value={state.settings.ownerName}
                onChange={(e) => updateSettings({ ownerName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="st-device" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nombre del dispositivo</label>
              <input
                id="st-device"
                value={state.settings.deviceName}
                onChange={(e) => updateSettings({ deviceName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="st-base" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Moneda base de informes</label>
              <select
                id="st-base"
                value={state.settings.baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="st-num" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Formato numérico</label>
              <select
                id="st-num"
                value={state.settings.numberFormat}
                onChange={(e) => updateSettings({ numberFormat: e.target.value as 'es-ES' | 'en-US' | 'es-MX' })}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="es-ES">1.234,56 (es-ES)</option>
                <option value="es-MX">1,234.56 (es-MX)</option>
                <option value="en-US">1,234.56 (en-US)</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-theme" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Tema visual</label>
              <select
                id="st-theme"
                value={state.settings.theme}
                onChange={(e) => updateSettings({ theme: e.target.value as 'dark' | 'light' })}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="dark">Oscuro (FinanCore)</option>
                <option value="light">Claro</option>
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[var(--text-primary)]">Reiniciar almacenamiento local</p>
              <p className="text-xs text-[var(--text-muted)]">Restaura el libro inicial de demostración en IndexedDB y localStorage.</p>
            </div>
            <button
              type="button"
              onClick={() => void resetAllData()}
              className="h-9 px-3 rounded-lg bg-[var(--color-expense-soft)] text-[var(--color-expense)] text-xs font-semibold hover:opacity-90 shrink-0"
            >
              Restablecer datos
            </button>
          </div>
        </div>
      )}

      {tab === 'currencies' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={handleAddRate} className="surface-card rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Registrar tasa histórica manual</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rt-from" className="block text-xs text-[var(--text-secondary)] mb-1">Desde</label>
                  <select id="rt-from" value={rateFrom} onChange={(e) => setRateFrom(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]">
                    {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="rt-to" className="block text-xs text-[var(--text-secondary)] mb-1">Hacia</label>
                  <select id="rt-to" value={rateTo} onChange={(e) => setRateTo(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]">
                    {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="rt-val" className="block text-xs text-[var(--text-secondary)] mb-1">Tasa</label>
                  <input id="rt-val" required value={rateValue} onChange={(e) => setRateValue(e.target.value)} placeholder="1.0950" className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs num text-[var(--text-primary)]" />
                </div>
                <div>
                  <label htmlFor="rt-dt" className="block text-xs text-[var(--text-secondary)] mb-1">Fecha efectiva</label>
                  <input id="rt-dt" type="date" required value={rateDate} onChange={(e) => setRateDate(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs num text-[var(--text-primary)]" />
                </div>
                <div>
                  <label htmlFor="rt-src" className="block text-xs text-[var(--text-secondary)] mb-1">Fuente</label>
                  <input id="rt-src" value={rateSource} onChange={(e) => setRateSource(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]" />
                </div>
              </div>
              <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">
                Guardar tasa
              </button>
            </form>

            <form onSubmit={handleAddCurrency} className="surface-card rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Añadir nueva moneda</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="cr-code" className="block text-xs text-[var(--text-secondary)] mb-1">Código ISO</label>
                  <input id="cr-code" required maxLength={6} value={newCurCode} onChange={(e) => setNewCurCode(e.target.value)} placeholder="COP" className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs num text-[var(--text-primary)]" />
                </div>
                <div className="col-span-2">
                  <label htmlFor="cr-name" className="block text-xs text-[var(--text-secondary)] mb-1">Nombre</label>
                  <input id="cr-name" required value={newCurName} onChange={(e) => setNewCurName(e.target.value)} placeholder="Peso colombiano" className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]" />
                </div>
                <div>
                  <label htmlFor="cr-sym" className="block text-xs text-[var(--text-secondary)] mb-1">Símbolo</label>
                  <input id="cr-sym" value={newCurSymbol} onChange={(e) => setNewCurSymbol(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]" />
                </div>
              </div>
              <div className="flex items-end gap-3">
                <div className="w-28">
                  <label htmlFor="cr-dec" className="block text-xs text-[var(--text-secondary)] mb-1">Decimales</label>
                  <input id="cr-dec" type="number" min={0} max={8} value={newCurDec} onChange={(e) => setNewCurDec(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs num text-[var(--text-primary)]" />
                </div>
                <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--accent-primary)]">
                  Agregar moneda
                </button>
              </div>
            </form>
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Historial de tasas ({state.exchangeRates.length})</h2>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 px-4">Par</th>
                    <th className="py-2.5 px-4 text-right">Tasa</th>
                    <th className="py-2.5 px-4">Fecha efectiva</th>
                    <th className="py-2.5 px-4">Fuente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {[...state.exchangeRates]
                    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
                    .map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-4 font-medium num text-[var(--text-primary)]">{r.fromCurrency} / {r.toCurrency}</td>
                        <td className="py-2 px-4 text-right num text-[var(--accent-primary)]">{r.rate}</td>
                        <td className="py-2 px-4 num text-[var(--text-secondary)]">{r.effectiveDate}</td>
                        <td className="py-2 px-4 text-[var(--text-muted)]">{r.source}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="surface-card rounded-xl p-6 space-y-5 max-w-xl">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Bloqueo por PIN o contraseña</h2>
              <p className="text-xs text-[var(--text-muted)]">
                La clave se protege mediante PBKDF2-SHA256 con sal aleatoria (120.000 iteraciones). Nunca se guarda en texto plano.
              </p>
            </div>
          </div>

          {state.settings.security.isLockEnabled ? (
            <div className="space-y-4">
              <p className="text-xs text-[var(--color-income)] font-medium">
                Bloqueo activo · Inactividad: {state.settings.security.autoLockMinutes} minutos
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={lockApp}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear ahora</span>
                </button>
                <button
                  type="button"
                  onClick={disablePinLock}
                  className="h-9 px-4 rounded-lg bg-[var(--color-expense-soft)] text-[var(--color-expense)] text-xs font-semibold"
                >
                  Desactivar bloqueo
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleEnablePin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sec-pin" className="block text-xs text-[var(--text-secondary)] mb-1">Nuevo PIN / contraseña (mín. 4)</label>
                  <input id="sec-pin" type="password" required value={pinInput} onChange={(e) => setPinInput(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
                </div>
                <div>
                  <label htmlFor="sec-min" className="block text-xs text-[var(--text-secondary)] mb-1">Bloqueo automático (min)</label>
                  <input id="sec-min" type="number" min={1} max={120} value={autoLockMin} onChange={(e) => setAutoLockMin(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
                </div>
              </div>
              <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">
                Activar bloqueo local
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="surface-card rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Respaldo cifrado (AES-256-GCM)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Genera una copia independiente y verificable por checksum que puede restaurarse sin conexión.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  aria-label="Contraseña de cifrado"
                  placeholder="Contraseña de respaldo"
                  value={backupPass}
                  onChange={(e) => setBackupPass(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void handleEncryptedBackup()}
                  className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Cifrar y descargar</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                <p className="text-xs font-medium text-[var(--text-secondary)]">Restaurar respaldo cifrado o JSON</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    aria-label="Contraseña para restaurar"
                    placeholder="Contraseña (si está cifrado)"
                    value={restorePass}
                    onChange={(e) => setRestorePass(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                  />
                  <input
                    ref={backupFileRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => void handleRestoreFile(e)}
                  />
                  <button
                    type="button"
                    onClick={() => backupFileRef.current?.click()}
                    className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Cargar respaldo</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Intercambio de paquetes locales (offline)</h2>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Exporta o fusiona cambios de forma idempotente (UUID + versión + checksum) entre navegadores o dispositivos. Los conflictos concurrentes nunca se sobrescriben automáticamente.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportSync}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-primary)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar delta</span>
                </button>
                <input
                  ref={syncFileRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => void handleImportSync(e)}
                />
                <button
                  type="button"
                  onClick={() => syncFileRef.current?.click()}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar y fusionar delta</span>
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Nota: en el entorno web no hay red mDNS nativa ni credenciales Supabase activas; el intercambio de paquetes usa la misma lógica de validación e idempotencia.
              </p>
            </div>
          </div>

          {openConflicts.length > 0 && (
            <div className="surface-card rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--color-warning)]">
                Conflictos pendientes ({openConflicts.length})
              </h3>
              <div className="divide-y divide-[var(--border-subtle)]">
                {openConflicts.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">{c.reason}</p>
                      <p className="text-xs text-[var(--text-muted)]">Tipo: {c.entityType} · Detectado {c.detectedAt.slice(0, 19).replace('T', ' ')}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => resolveConflict(c.id, 'local')}
                        className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)]"
                      >
                        Conservar local
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveConflict(c.id, 'remote')}
                        className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold"
                      >
                        Aplicar remota
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {state.syncSessions.length > 0 && (
            <div className="surface-card rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Historial de fusiones locales</h3>
              <div className="divide-y divide-[var(--border-subtle)] text-xs">
                {state.syncSessions.slice(0, 8).map((s) => (
                  <div key={s.id} className="py-2 flex justify-between gap-3">
                    <span className="text-[var(--text-secondary)]">{s.peerDeviceName} · {s.summary}</span>
                    <span className="num text-[var(--text-muted)]">{s.completedAt.slice(0, 19).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Registro de auditoría ({state.auditLogs.length})
            </h2>
          </div>
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-2.5 px-4">Fecha / Hora</th>
                  <th className="py-2.5 px-4">Acción</th>
                  <th className="py-2.5 px-4">Resumen</th>
                  <th className="py-2.5 px-4 hidden md:table-cell">Dispositivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {state.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-4 num text-[var(--text-muted)] whitespace-nowrap">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2 px-4 text-[var(--accent-primary)] font-medium whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2 px-4 text-[var(--text-primary)]">{log.summary}</td>
                    <td className="py-2 px-4 hidden md:table-cell num text-[var(--text-muted)]">{log.deviceId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
