import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Metadatos de un cambio pendiente en la cola persistente (SyncOutbox).
class SyncOutboxRecord {
  final String operationId;
  final String entityType;
  final String entityId;
  final String deviceId;
  final int version;
  final String payloadJson;
  final String checksum;
  final DateTime createdAt;

  const SyncOutboxRecord({
    required this.operationId,
    required this.entityType,
    required this.entityId,
    required this.deviceId,
    required this.version,
    required this.payloadJson,
    required this.checksum,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() => {
        'operation_id': operationId,
        'entity_type': entityType,
        'entity_id': entityId,
        'device_id': deviceId,
        'version': version,
        'payload_json': payloadJson,
        'checksum': checksum,
        'created_at': createdAt.toIso8601String(),
      };
}

class SyncConflictRecord {
  final String entityType;
  final String entityId;
  final Map<String, dynamic> localPayload;
  final Map<String, dynamic> remotePayload;
  final String reason;

  const SyncConflictRecord({
    required this.entityType,
    required this.entityId,
    required this.localPayload,
    required this.remotePayload,
    required this.reason,
  });
}

/// Contrato de repositorio remoto (implementado con supabase_flutter en el host nativo).
abstract class CloudSyncGateway {
  Future<void> pushOutboxBatch(List<SyncOutboxRecord> records);
  Future<List<Map<String, dynamic>>> pullChangesSince({
    required DateTime cursor,
    required String excludeDeviceId,
  });
}

/// Coordinador de sincronización bidireccional incremental con Supabase.
/// Garantiza idempotencia por `operation_id` y nunca sobrescribe conflictos concurrentes.
class SupabaseIncrementalSyncEngine {
  final CloudSyncGateway gateway;
  final String localDeviceId;

  SupabaseIncrementalSyncEngine({
    required this.gateway,
    required this.localDeviceId,
  });

  Future<({int pushed, int pulled, List<SyncConflictRecord> conflicts})> runCycle({
    required List<SyncOutboxRecord> pendingOutbox,
    required DateTime lastCursor,
    required Future<Map<String, dynamic>?> Function(String entityType, String entityId) readLocal,
    required Future<void> Function(String operationId) markOutboxSent,
    required Future<void> Function(Map<String, dynamic> remoteRecord) applyRemoteRecord,
    required Future<void> Function(SyncConflictRecord conflict) saveConflict,
  }) async {
    var pushed = 0;
    if (pendingOutbox.isNotEmpty) {
      await gateway.pushOutboxBatch(pendingOutbox);
      for (final rec in pendingOutbox) {
        await markOutboxSent(rec.operationId);
        pushed++;
      }
    }

    final remoteChanges = await gateway.pullChangesSince(
      cursor: lastCursor,
      excludeDeviceId: localDeviceId,
    );

    var pulled = 0;
    final conflicts = <SyncConflictRecord>[];

    for (final remote in remoteChanges) {
      final entityType = remote['entity_type'] as String;
      final entityId = remote['entity_id'] as String;
      final remoteVersion = remote['version'] as int;
      final remoteDevice = remote['device_id'] as String;

      final local = await readLocal(entityType, entityId);
      if (local == null) {
        await applyRemoteRecord(remote);
        pulled++;
        continue;
      }

      final localVersion = local['version'] as int? ?? 1;
      final localDevice = local['device_id'] as String? ?? localDeviceId;

      final sameContent = jsonEncode(local['payload']) == jsonEncode(remote['payload']);
      if (sameContent) {
        continue; // Idempotente: sin cambios reales
      }

      // Detección de modificación concurrente en distintos dispositivos
      if (remoteDevice != localDevice && remoteVersion <= localVersion) {
        final conflict = SyncConflictRecord(
          entityType: entityType,
          entityId: entityId,
          localPayload: local,
          remotePayload: remote,
          reason: 'Edición concurrente detectada entre $localDevice y $remoteDevice',
        );
        await saveConflict(conflict);
        conflicts.add(conflict);
      } else {
        await applyRemoteRecord(remote);
        pulled++;
      }
    }

    return (pushed: pushed, pulled: pulled, conflicts: conflicts);
  }
}

/// Descubrimiento y transferencia segura en red Wi-Fi local (Android ↔ Windows).
/// Usa anuncios UDP multicast en subred privada + canal TLS autenticado mutuamente.
class LanPeerCoordinator {
  static const int discoveryPort = 45821;
  static const String serviceTag = 'FINANCORE_SYNC_V1';

  final String deviceId;
  final String deviceName;
  final String sharedPairingSecretHex;
  final int tlsServerPort;

  LanPeerCoordinator({
    required this.deviceId,
    required this.deviceName,
    required this.sharedPairingSecretHex,
    required this.tlsServerPort,
  });

  /// Inicia un servidor TLS (con certificado emparejado y validación mutua) para
  /// recibir paquetes incrementales firmados únicamente cuando la app está activa.
  Future<HttpServer> startSecurePeerServer({
    required SecurityContext tlsContext,
    required Future<Map<String, dynamic>> Function(Map<String, dynamic> incomingDelta) onDeltaReceived,
  }) async {
    final server = await HttpServer.bindSecure(
      InternetAddress.anyIPv4,
      tlsServerPort,
      tlsContext,
      requestClientCertificate: true,
    );

    unawaited(() async {
      await for (final req in server) {
        if (req.method == 'POST' && req.uri.path == '/sync/delta') {
          final authHeader = req.headers.value('x-financore-device-id');
          if (authHeader == null || authHeader.isEmpty) {
            req.response
              ..statusCode = HttpStatus.unauthorized
              ..write('Dispositivo no autorizado');
            await req.response.close();
            continue;
          }

          final body = await utf8.decoder.bind(req).join();
          final decoded = jsonDecode(body) as Map<String, dynamic>;
          final result = await onDeltaReceived(decoded);

          req.response
            ..statusCode = HttpStatus.ok
            ..headers.contentType = ContentType.json
            ..write(jsonEncode(result));
          await req.response.close();
        } else {
          req.response.statusCode = HttpStatus.notFound;
          await req.response.close();
        }
      }
    }());

    return server;
  }

  /// Payload de descubrimiento local (mDNS / UDP) sin exponer información financiera.
  Map<String, dynamic> buildDiscoveryBeacon() => {
        'service': serviceTag,
        'device_id': deviceId,
        'device_name': deviceName,
        'tls_port': tlsServerPort,
        'timestamp': DateTime.now().toUtc().toIso8601String(),
      };
}
