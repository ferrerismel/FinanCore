import 'dart:async';
import 'package:drift/drift.dart';

part 'financore_database.g.dart';

/// Tabla del plan contable (ChartOfAccounts).
class ChartOfAccountsTable extends Table {
  @override
  String get tableName => 'chart_of_accounts';

  TextColumn get code => text()();
  TextColumn get name => text()();
  TextColumn get category => text()(); // asset | liability | equity | income | expense
  TextColumn get normalSide => text()(); // debit | credit
  BoolColumn get isSystem => boolean().withDefault(const Constant(true))();

  @override
  Set<Column> get primaryKey => {code};
}

/// Cuentas financieras físicas o lógicas del propietario.
class AccountsTable extends Table {
  @override
  String get tableName => 'accounts';

  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get type => text()();
  TextColumn get liquidity => text()();
  TextColumn get currency => text()();
  TextColumn get institution => text().withDefault(const Constant(''))();
  IntColumn get openingBalanceMinor => integer()();
  TextColumn get openingDate => text()();
  IntColumn get creditLimitMinor => integer().nullable()();
  TextColumn get chartCode => text().references(ChartOfAccountsTable, #code)();
  BoolColumn get isArchived => boolean().withDefault(const Constant(false))();
  IntColumn get version => integer().withDefault(const Constant(1))();
  TextColumn get deviceId => text()();
  TextColumn get syncStatus => text().withDefault(const Constant('local'))();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Cabecera de asientos contables (inmutables una vez confirmados).
class JournalEntriesTable extends Table {
  @override
  String get tableName => 'journal_entries';

  TextColumn get id => text()();
  TextColumn get referenceType => text()();
  TextColumn get referenceId => text()();
  TextColumn get entryDate => text()();
  TextColumn get description => text()();
  TextColumn get valuationCurrency => text()();
  BoolColumn get isReversal => boolean().withDefault(const Constant(false))();
  TextColumn get reversalOfEntryId => text().nullable()();
  TextColumn get status => text().withDefault(const Constant('posted'))();
  TextColumn get operationId => text().unique()();
  TextColumn get deviceId => text()();
  IntColumn get version => integer().withDefault(const Constant(1))();
  TextColumn get syncStatus => text().withDefault(const Constant('local'))();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Líneas de asiento en unidades mínimas enteras (prohibido double/REAL).
class JournalLinesTable extends Table {
  @override
  String get tableName => 'journal_lines';

  TextColumn get id => text()();
  TextColumn get entryId => text().references(JournalEntriesTable, #id)();
  TextColumn get chartCode => text().references(ChartOfAccountsTable, #code)();
  TextColumn get accountId => text().nullable().references(AccountsTable, #id)();
  TextColumn get side => text()(); // debit | credit
  IntColumn get originalAmountMinor => integer().check(originalAmountMinor.isBiggerThanValue(0))();
  TextColumn get originalCurrency => text()();
  IntColumn get valuationAmountMinor => integer().check(valuationAmountMinor.isBiggerThanValue(0))();
  TextColumn get valuationCurrency => text()();
  TextColumn get exchangeRateDecimal => text()(); // exact decimal string
  TextColumn get rateDate => text()();
  TextColumn get memo => text().withDefault(const Constant(''))();

  @override
  Set<Column> get primaryKey => {id};
}

/// Excepción estricta lanzada antes de persistir un asiento descuadrado.
class AccountingInvariantException implements Exception {
  final String message;
  final int debitTotalMinor;
  final int creditTotalMinor;

  const AccountingInvariantException(
    this.message, {
    required this.debitTotalMinor,
    required this.creditTotalMinor,
  });

  @override
  String toString() =>
      'AccountingInvariantException: $message (Debe=$debitTotalMinor, Haber=$creditTotalMinor)';
}

/// DTO para persistencia atómica de asientos en Drift.
class JournalLineDraft {
  final String id;
  final String chartCode;
  final String? accountId;
  final String side; // 'debit' | 'credit'
  final int originalAmountMinor;
  final String originalCurrency;
  final int valuationAmountMinor;
  final String valuationCurrency;
  final String exchangeRateDecimal;
  final String rateDate;
  final String memo;

  const JournalLineDraft({
    required this.id,
    required this.chartCode,
    this.accountId,
    required this.side,
    required this.originalAmountMinor,
    required this.originalCurrency,
    required this.valuationAmountMinor,
    required this.valuationCurrency,
    required this.exchangeRateDecimal,
    required this.rateDate,
    this.memo = '',
  });
}

@DriftDatabase(
  tables: [
    ChartOfAccountsTable,
    AccountsTable,
    JournalEntriesTable,
    JournalLinesTable,
  ],
)
class FinanCoreDatabase extends _$FinanCoreDatabase {
  FinanCoreDatabase(super.executor);

  @override
  int get schemaVersion => 1;

  /// Validación contable estricta antes de abrir la escritura en SQLite.
  static void assertBalancedEntry({
    required String valuationCurrency,
    required List<JournalLineDraft> lines,
  }) {
    if (lines.length < 2) {
      throw const AccountingInvariantException(
        'Todo asiento contable debe contener al menos 2 líneas.',
        debitTotalMinor: 0,
        creditTotalMinor: 0,
      );
    }

    var debitValuation = 0;
    var creditValuation = 0;
    var debitOriginal = 0;
    var creditOriginal = 0;
    final currencies = <String>{};

    for (final line in lines) {
      if (line.originalAmountMinor <= 0 || line.valuationAmountMinor <= 0) {
        throw AccountingInvariantException(
          'Los importes en unidades mínimas deben ser enteros positivos.',
          debitTotalMinor: debitValuation,
          creditTotalMinor: creditValuation,
        );
      }
      if (line.valuationCurrency != valuationCurrency) {
        throw AccountingInvariantException(
          'Moneda de valoración inconsistente (${line.valuationCurrency} != $valuationCurrency).',
          debitTotalMinor: debitValuation,
          creditTotalMinor: creditValuation,
        );
      }

      currencies.add(line.originalCurrency);
      if (line.side == 'debit') {
        debitValuation += line.valuationAmountMinor;
        debitOriginal += line.originalAmountMinor;
      } else if (line.side == 'credit') {
        creditValuation += line.valuationAmountMinor;
        creditOriginal += line.originalAmountMinor;
      } else {
        throw AccountingInvariantException(
          'Lado contable inválido: ${line.side}',
          debitTotalMinor: debitValuation,
          creditTotalMinor: creditValuation,
        );
      }
    }

    if (debitValuation != creditValuation) {
      throw AccountingInvariantException(
        'Descuadre en doble entrada: la suma de débitos no coincide con créditos.',
        debitTotalMinor: debitValuation,
        creditTotalMinor: creditValuation,
      );
    }

    if (currencies.length == 1 && debitOriginal != creditOriginal) {
      throw AccountingInvariantException(
        'Descuadre nominal en asiento de moneda única.',
        debitTotalMinor: debitOriginal,
        creditTotalMinor: creditOriginal,
      );
    }
  }

  /// Persiste atómicamente un asiento y sus líneas solo si las sumas cuadran al 100%.
  Future<void> postBalancedEntry({
    required JournalEntriesTableCompanion entry,
    required String valuationCurrency,
    required List<JournalLineDraft> lines,
  }) async {
    assertBalancedEntry(valuationCurrency: valuationCurrency, lines: lines);

    await transaction(() async {
      await into(journalEntriesTable).insert(entry);
      final entryId = entry.id.value;

      for (final line in lines) {
        await into(journalLinesTable).insert(
          JournalLinesTableCompanion.insert(
            id: line.id,
            entryId: entryId,
            chartCode: line.chartCode,
            accountId: Value(line.accountId),
            side: line.side,
            originalAmountMinor: line.originalAmountMinor,
            originalCurrency: line.originalCurrency,
            valuationAmountMinor: line.valuationAmountMinor,
            valuationCurrency: line.valuationCurrency,
            exchangeRateDecimal: line.exchangeRateDecimal,
            rateDate: line.rateDate,
            memo: Value(line.memo),
          ),
        );
      }
    });
  }

  /// Reconstruye el saldo exacto de una cuenta exclusivamente desde journal_lines.
  Future<int> rebuildAccountBalanceMinor(String accountId) async {
    final account = await (select(accountsTable)..where((a) => a.id.equals(accountId))).getSingle();
    final lines = await (select(journalLinesTable)..where((l) => l.accountId.equals(accountId))).get();
    final isLiability = account.type == 'credit_card';

    var balance = 0;
    for (final line in lines) {
      if (isLiability) {
        balance += line.side == 'credit' ? line.originalAmountMinor : -line.originalAmountMinor;
      } else {
        balance += line.side == 'debit' ? line.originalAmountMinor : -line.originalAmountMinor;
      }
    }
    return balance;
  }

  /// Verifica la integridad global de todos los asientos almacenados en SQLite.
  Future<bool> verifyFullLedgerIntegrity() async {
    final rows = await customSelect(
      '''
      SELECT
        entry_id,
        SUM(CASE WHEN side = 'debit' THEN valuation_amount_minor ELSE 0 END) AS total_debit,
        SUM(CASE WHEN side = 'credit' THEN valuation_amount_minor ELSE 0 END) AS total_credit
      FROM journal_lines
      GROUP BY entry_id
      HAVING total_debit != total_credit
      ''',
    ).get();
    return rows.isEmpty;
  }
}
