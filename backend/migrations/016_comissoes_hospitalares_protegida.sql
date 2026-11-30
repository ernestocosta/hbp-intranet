-- ============================================================
-- Intranet HBP — Senha na pasta "Comissões Hospitalares" (016)
-- Ao clicar em Comissões Hospitalares pede usuário/senha (Diretoria Técnica);
-- depois de entrar, navega pelas subpastas e anexa direto. Só o TI exclui.
-- Remove a pasta "Comissões" e a subpasta "Óbitos" criadas antes
-- (arquivos que existirem nelas são movidos, nada é perdido).
-- Idempotente; o server.js também aplica isto no startup.
-- ============================================================

-- Arquivos da subpasta "Óbitos" (criada antes) vão para a "Comissão de Óbito..." de Comissões Hospitalares
UPDATE documents
   SET folder_id = (
     SELECT f.id FROM folders f JOIN folders p ON p.id = f.parent_id
      WHERE p.name = 'Comissões Hospitalares' AND p.parent_id IS NULL AND f.name ILIKE 'Comissão de Óbito%'
      LIMIT 1
   )
 WHERE folder_id IN (SELECT id FROM folders WHERE system_key = 'comissoes_obitos')
   AND EXISTS (
     SELECT 1 FROM folders f JOIN folders p ON p.id = f.parent_id
      WHERE p.name = 'Comissões Hospitalares' AND p.parent_id IS NULL AND f.name ILIKE 'Comissão de Óbito%'
   );

-- Arquivos da raiz "Comissões" (criada antes) vão para a raiz de Comissões Hospitalares
UPDATE documents
   SET folder_id = (SELECT id FROM folders WHERE name = 'Comissões Hospitalares' AND parent_id IS NULL LIMIT 1)
 WHERE folder_id IN (SELECT id FROM folders WHERE system_key = 'comissoes' AND parent_id IS NULL AND name = 'Comissões')
   AND EXISTS (SELECT 1 FROM folders WHERE name = 'Comissões Hospitalares' AND parent_id IS NULL);

-- Remove a pasta "Comissões" e a subpasta "Óbitos"
DELETE FROM folders WHERE system_key = 'comissoes_obitos';

DELETE FROM folders WHERE system_key = 'comissoes' AND parent_id IS NULL AND name = 'Comissões';

-- Comissões Hospitalares passa a pedir login (Diretoria Técnica) ao clicar; anexo direto lá dentro
UPDATE folders
   SET system_key = 'comissoes', is_locked = TRUE
 WHERE name = 'Comissões Hospitalares'
   AND parent_id IS NULL
   AND system_key IS NULL
   AND NOT EXISTS (SELECT 1 FROM folders x WHERE x.system_key = 'comissoes');
