-- ============================================================
-- Intranet HBP — Subpastas padrão de cada comissão (018)
-- Toda comissão dentro de Comissões Hospitalares passa a ter:
-- Regimento interno, Ata digitalizada, Indicadores, Cronograma, Relatório e POPs.
-- Idempotente (só cria o que falta). O server.js também roda no startup,
-- então uma comissão nova ganha as subpastas no próximo deploy/reinício.
-- ============================================================

-- Cria em cada comissão (subpasta direta de Comissões Hospitalares) as subpastas padrão que faltarem
INSERT INTO folders (name, department, parent_id)
SELECT s.nome, c.department, c.id
  FROM folders c
  JOIN folders r ON r.id = c.parent_id AND r.system_key = 'comissoes' AND r.parent_id IS NULL
 CROSS JOIN (VALUES
   ('Regimento interno'),
   ('Ata digitalizada'),
   ('Indicadores'),
   ('Cronograma'),
   ('Relatório'),
   ('POPs')
 ) AS s(nome)
 WHERE NOT EXISTS (
   SELECT 1 FROM folders x WHERE x.parent_id = c.id AND lower(x.name) = lower(s.nome)
 );
