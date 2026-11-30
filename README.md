# Intranet Corporativa

Portal interno dos colaboradores: documentos institucionais por pasta e perfil, avisos, indicadores, diretoria, atalhos e áreas restritas como escala médica e atas de comissões.

> Sistema em produção no Hospital Beneficente Portuguesa do Pará (HBP). Código publicado como portfólio, com autorização da instituição. Base de dados, nomes, credenciais e endereços internos foram removidos; os valores de configuração são exemplos.

## O problema

Normas, protocolos, escalas e comunicados circulavam por e-mail, grupos de mensagem e pastas de rede. O colaborador não sabia onde estava a versão vigente de um documento, e as áreas (qualidade, RH, secretaria, comissões) não tinham como publicar conteúdo sem depender da TI.

## O que o sistema faz

- **Documentos** organizados em pastas, com permissão por perfil (qualidade, RH, secretaria etc.), visualização no navegador e conversão automática de `.docx` para PDF.
- **Avisos, indicadores e conteúdo da página inicial** (banners, atalhos, blocos e gráficos) editáveis pelas áreas, sem passar pela TI.
- **Diretoria e missão/valores** institucionais.
- **Área de escala** protegida: a secretaria publica os PDFs, o acesso usa o login do Soul MV de cada pessoa e todo acesso e download fica registrado.
- **Comissões** com pasta protegida por senha e subpastas, e rascunhos de atas.
- **Auditoria** de acessos e alterações.
- **Aviso de manutenção** que pode ser ligado em todos os sistemas publicados no servidor de uma vez.

## Perfis de acesso

Login com o usuário de rede (Active Directory via LDAP) para a equipe, e perfis de administrador, gestor e áreas específicas que controlam quem publica em cada pasta.

## Arquitetura

```mermaid
flowchart LR
    U[Navegador] --> F[Nginx<br/>frontend React]
    F -- /api --> B[API Node/Express]
    B --> P[(PostgreSQL<br/>conteúdo, documentos, permissões, logs)]
    B -- LDAP --> AD[Active Directory]
    B -- leitura --> O[(Oracle Soul MV<br/>login da escala)]
    B --> L[LibreOffice<br/>docx para PDF]
```

## Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS v3 |
| Backend | Node.js 20, Express |
| Banco | PostgreSQL 16 |
| Autenticação | Active Directory (LDAP) e Soul MV para áreas restritas |
| Documentos | LibreOffice headless no container para conversão de `.docx` |
| Infra | Docker Compose, Nginx, CI/CD no GitLab |

## Decisões técnicas

- **Compatível com o navegador do hospital.** Parte das estações usa um navegador baseado em uma versão antiga do Chromium; o projeto foi migrado do Tailwind v4 para o v3 com PostCSS para funcionar nele.
- **PDF sempre disponível.** Documentos Word são convertidos para PDF no servidor, então qualquer estação consegue visualizar sem ter o Office instalado.
- **Áreas restritas sem senha nova.** A escala usa o próprio login do MV de cada pessoa, com log de acesso e download para a secretaria.
- **Manutenção sem derrubar nada.** O aviso de manutenção é injetado pelo Nginx (`sub_filter`) e ligado ou desligado por um link simbólico.

## Como rodar

Pré-requisitos: Docker e Docker Compose.

```bash
cp .env.example .env
docker compose up -d --build
```

- Frontend: http://localhost:8080
- API: http://localhost:3000/health

As migrations em `backend/migrations` criam o schema e um conteúdo inicial de exemplo.

## Estrutura

```
backend/
  src/
    controllers/  autenticação, documentos, avisos, indicadores, CMS, diretoria,
                  missão, escala, comissões, atas, administração
    services/     LDAP e Soul MV
  migrations/     schema e conteúdo inicial
frontend/         portal e área administrativa
```

## Autor

**Ernesto Brito Costa** — Desenvolvedor Full Stack no HBP
[LinkedIn](https://www.linkedin.com/in/ernestobritocosta) · [Portfólio](https://ernestocosta.com)
