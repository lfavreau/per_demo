-- Elimina la gestión de redes (catálogo de dispositivos y activaciones).
-- Las tablas estaban vacías en Turso según la auditoría; la funcionalidad se retira de la app.

DROP TABLE IF EXISTS "NetworkActivation";
DROP TABLE IF EXISTS "NetworkDevice";
