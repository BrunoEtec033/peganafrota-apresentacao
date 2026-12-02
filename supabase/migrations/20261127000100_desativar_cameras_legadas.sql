-- A integração USB não usa dispositivos pareados nem OCR no servidor.
-- Preserva todas as capturas, passagens e configurações históricas.
update public.cameras set active = false, automatic_enabled = false;
update private.camera_credentials set revoked_at = now() where revoked_at is null;
