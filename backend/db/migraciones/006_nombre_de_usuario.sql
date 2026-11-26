-- 006, Nombre de usuario para iniciar sesión (en vez del mail).
-- Correr una sola vez en el SQL Editor de Supabase.

alter table usuarios add column usuario text check (usuario is null or usuario ~ '^[a-z0-9._-]{3,30}$');
create unique index usuarios_usuario_unico on usuarios (usuario) where usuario is not null;
