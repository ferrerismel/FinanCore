# FinanCore

Aplicación integral de gestión de finanzas personales en español con arquitectura **offline-first**, **motor contable de doble entrada**, soporte **multimoneda con tasas históricas**, seguridad local y exportación de informes y respaldos cifrados.

## Características principales

### Módulos funcionales
- **Dashboard financiero**: patrimonio neto, activos financieros, pasivos, dinero disponible/restringido, ingresos, gastos, balance neto, porcentaje de ahorro y 6 gráficos interactivos (ingresos frente a gastos, evolución patrimonial, gastos por categoría, distribución por moneda, evolución del ahorro y saldos por cuenta) con filtros por período, cuenta, moneda y categoría.
- **Movimientos**: registro manual de ingresos y gastos con búsqueda avanzada (texto, fecha, importe, cuenta, categoría, moneda, tipo y estado), edición de metadatos, duplicación, inspección del asiento de doble entrada y reversión no destructiva mediante asiento inverso.
- **Cuentas**: gestión de efectivo, cuenta bancaria, tarjeta de débito, tarjeta de crédito (con diferenciación entre deuda actual y crédito disponible), billetera digital, ahorro, inversión y cuentas personalizadas, con conciliación frente al libro diario y archivado.
- **Transferencias**: operaciones atómicas en la misma moneda o multimoneda, con separación contable de comisiones bancarias (`5090`) y diferencias cambiarias (`3090`). Las transferencias propias no alteran ingresos ni gastos.
- **Presupuestos**: límites mensuales por categoría, por cuenta o globales, multimoneda, con umbrales de alerta y clonado hacia el mes siguiente sin alterar saldos contables.
- **Ahorros y objetivos**: asignaciones lógicas con cuenta asociada opcional, historial de aportaciones y seguimiento de progreso sin duplicar activos.
- **Deudas y préstamos**: registro de deudas contraídas y préstamos concedidos diferenciando amortización de capital (`2020`/`1060`), intereses (`5080`/`4030`) y comisiones (`5090`).
- **Activos e inversiones**: posiciones estrictamente financieras (efectivo, depósitos, acciones, ETF, fondos, bonos, criptomonedas) con valoración histórica manual y cálculo de plusvalía/minusvalía latente.
- **Recurrentes**: reglas diarias, semanales, mensuales, trimestrales y anuales que requieren confirmación manual antes de contabilizarse.
- **Calendario**: vista mensual y de agenda con movimientos confirmados, vencimientos de deudas, reglas recurrentes y fechas objetivo de ahorro.
- **Informes**: balance patrimonial, flujo de efectivo histórico, gastos por categoría, conciliación del libro contable y exportación real a **PDF**, **XLSX**, **CSV (UTF-8)**, **JSON** e impresión.
- **Configuración**: moneda base configurable, monedas activas, tasas de cambio históricas manuales, formato numérico, tema oscuro/claro, bloqueo con PIN, respaldos cifrados, intercambio local de paquetes y registro de auditoría.

## Arquitectura e integridad contable

### Separación por capas (`src/`)
- `src/domain/`: lógica pura sin dependencias de React ni navegador:
  - `types.ts`: entidades del dominio financiero, contable y de sincronización.
  - `money.ts`: aritmética exacta en unidades mínimas enteras (`BigInt` para tasas escaladas a `10^8`, sin `double` para cálculos monetarios), búsqueda de tasas históricas (nunca usa tasas futuras ni inventa cotizaciones faltantes) y formateo numérico consistente (`es-ES`, `es-MX`, `en-US`).
  - `accounting.ts`: motor de doble entrada con plan de cuentas, validación estricta de cuadre (`Debe === Haber`) previa a la persistencia (`assertJournalEntryBalanced`), transferencias multimoneda, desglose de pagos de deuda, asientos inversos, reconstrucción de saldos desde `journalLines` y conciliación global.
  - `analytics.ts`: métricas patrimoniales, series mensuales, uso de presupuestos y resúmenes de deudas e inversiones.
  - `sync.ts`: empaquetado con checksum FNV-1a, fusión idempotente por UUID/versión y detección/resolución manual de conflictos concurrentes.
  - `seed.ts`: datos iniciales realistas en español creados íntegramente a través del motor de doble entrada.
  - `accounting.test.ts`: suite de pruebas unitarias con `node:test`.
- `src/infrastructure/`:
  - `storage.ts`: persistencia offline-first en **IndexedDB** con respaldo en `localStorage`.
  - `crypto.ts`: hash de PIN con **PBKDF2-SHA256** (120.000 iteraciones y sal aleatoria) y cifrado/descifrado de respaldos con **AES-256-GCM** (150.000 iteraciones PBKDF2).
  - `exports.ts`: generación de archivos CSV, JSON, XLSX (`xlsx`) y PDF (`jspdf` + `jspdf-autotable`).
- `src/application/FinanceContext.tsx`: coordinación de operaciones atómicas, persistencia automática, auditoría, bloqueo por inactividad, tema y resolución de conflictos.
- `src/components/`: interfaz responsive en español con barra lateral de escritorio, barra inferior móvil con menú **Más** y botón flotante de registro rápido.

### Paquetes de referencia multiplataforma incluidos
El repositorio incluye además código fuente de referencia para una arquitectura Flutter/Dart y Supabase:
- `packages/finance_database/lib/financore_database.dart`: esquema **Drift/SQLite** en enteros mínimos con validación estricta de cuadre (`assertBalancedEntry`) antes de persistir asientos, reconstrucción de saldos e integridad global.
- `packages/finance_sync/lib/hybrid_sync.dart`: motor de sincronización incremental bidireccional para **Supabase** (`SyncOutbox` idempotente + detección de conflictos) y coordinador **LAN** por descubrimiento y servidor TLS con autenticación mutua.
- `supabase/migrations/001_init_financore.sql`: migración PostgreSQL con columnas `BIGINT` en unidades mínimas, trigger diferido de cuadre contable, tabla `sync_outbox_log` y políticas **RLS** por propietario.

## Diseño visual
- **Tema oscuro (predeterminado)**: fondo `#0B1220`, superficies `#131F30`, superficies elevadas `#1A2A40`, primario `#29B6F6`, ingresos `#22C993`, gastos `#F06B75`, advertencias `#F5B942`, texto `#F1F5F9`.
- **Tema claro**: alternable en cualquier momento desde la barra lateral o Configuración.
- Tipografía: **Plus Jakarta Sans** para interfaz e **IBM Plex Mono** con `tabular-nums` para cifras monetarias y tablas.

## Requisitos y comandos (aplicación web)

```bash
# Instalar dependencias
npm install

# Ejecutar en desarrollo (puerto 3000)
npm run dev

# Verificar tipos TypeScript
npm run lint

# Ejecutar pruebas unitarias del motor contable y sincronización
npx --yes tsx --test src/domain/accounting.test.ts

# Compilar para producción
npm run build

# Previsualizar compilación de producción
npm run preview
```

## Pruebas cubiertas (`src/domain/accounting.test.ts`)
1. Conversión exacta a unidades mínimas sin errores de coma flotante.
2. Búsqueda de tasas históricas sin utilizar fechas futuras y retorno `null` cuando falta tasa.
3. Conciliación completa de doble entrada sobre los datos iniciales.
4. Rechazo estricto (`AccountingInvariantError`) de asientos descuadrados antes de persistir.
5. Transferencias multimoneda con comisiones separadas sin inflar ingresos ni gastos.
6. Reversión mediante asiento inverso que neutraliza el efecto en saldos sin eliminar el registro original.
7. Desglose de pagos de deuda en capital, intereses y comisión.
8. Cambio de moneda base sin mutar importes ni monedas originales.
9. Fusión idempotente de paquetes de sincronización y detección/resolución de conflictos concurrentes.

## Alcance y limitaciones actuales
- **Ejecución directa en este entorno**: la aplicación web React/TypeScript/Vite, su persistencia local, sus exportaciones, su seguridad local (PIN y respaldos AES-256-GCM) y las 9 pruebas unitarias del dominio están operativas y verificadas.
- **No ejecutado en este contenedor web**: los archivos Dart de `packages/finance_database` y `packages/finance_sync`, las compilaciones nativas de **Android** y **Windows**, la conexión real a una instancia **Supabase**, la biometría nativa (Android / Windows Hello) y el descubrimiento automático **mDNS/TLS** en red Wi-Fi local requieren un entorno Flutter con las herramientas nativas y credenciales propias de Supabase.
- **Sincronización en la versión web**: disponible mediante exportación e importación manual de paquetes delta JSON firmados con checksum (misma lógica de idempotencia y resolución de conflictos).
- **Sin IA ni integraciones bancarias automáticas**: todos los registros y tasas son manuales y permanecen bajo control local del propietario.
