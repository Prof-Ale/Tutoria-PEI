# Plano técnico de evolução 2027 — Tutoria PEI

## Escopo e independência
A Tutoria PEI permanece repositório, aplicação, modelo de dados, implantação e governança independentes. Não importar runtime nem dependências do MathLab Aulas Visuais. Integrações futuras, se solicitadas, devem ocorrer por formatos explícitos de exportação/importação.

## Linha de base observada
- Versão declarada: 0.2.4.
- core.js e app.js concentram a lógica principal.
- tests.mjs contém suíte própria baseada em Node.
- audit-pre-github.mjs verifica padrões de arquivos de cofre, nomes fictícios e telefones.
- A auditoria pré-GitHub não substitui validação de privacidade e precisa ser incorporada ao CI.
- Os workflows observados estavam focados em publicação Pages; publicação bem-sucedida não comprova testes funcionais.
- A aplicação declara expressamente que o protótipo usa estudantes fictícios e não deve receber dados reais.

## P0 — Gate de qualidade e proteção de dados
1. Automatizar testes e auditoria pré-GitHub.
   Aceite: workflow em pull_request e push executa node tests.mjs, node audit-pre-github.mjs e validação sintática; qualquer erro bloqueia publicação.
   Evidência: execução Actions verde e logs dos comandos.
2. Preservar a regra de dados fictícios.
   Aceite: aviso visível nas telas pertinentes; auditoria não permite envelopes de cofre ou possíveis dados reais no repositório; falsos positivos documentados e revisados.
   Evidência: fixtures de detecção, logs de auditoria e inspeção dos arquivos versionados.
3. Validar ciclo de vida do cofre.
   Aceite: testes para criação, desbloqueio, bloqueio automático, recuperação, troca de senha, falha de descriptografia, corrupção, limpeza do DOM e encerramento de sessão.
   Evidência: testes automatizados e roteiro manual com dados fictícios.

## P1 — Sincronização e integridade
1. Exercitar sincronização real em ambiente Google OAuth de teste.
   Aceite: primeiro dispositivo, segundo dispositivo, atualização concorrente, falha de rede, token expirado e retomada não geram perda nem duplicação.
   Evidência: roteiro reproduzível, logs sanitizados e IDs de execução.
2. Completar testes de merge e exclusão.
   Aceite: tombstones, exclusão concorrente, ressurreição, idempotência, conflito, edição obsoleta e reconciliação têm comportamento documentado e testado.
   Evidência: testes unitários com estados controlados e relatório de cenários.
3. Validar exportações e relatórios.
   Aceite: exportação seletiva exclui campos restritos por padrão; conteúdo exportado corresponde às escolhas explícitas do tutor.
   Evidência: fixtures de exportação e comparação de conteúdo.

## P1 — Identidade visual e acessibilidade
1. Refinar painel, navegação, perfil, linha do tempo e formulários.
   Aceite: responsividade em 360/768/1024/1440 px; sem overflow; hierarquia consistente; foco visível e rótulos.
   Evidência: capturas em larguras distintas e testes de navegador.
2. Auditar impressão e documentos.
   Aceite: cabeçalhos, tabelas, paginação e margens legíveis em A4; sem elementos de interface impressos indevidamente.
   Evidência: PDFs de amostra com dados fictícios e checklist visual.

## P2 — Governança e manutenibilidade
1. Proteger main e exigir PR.
   Aceite: branch protection, checks obrigatórios, bloqueio de force push e revisão antes do merge.
   Evidência: configuração do repositório e PR demonstrativa.
2. Formalizar política de dados.
   Aceite: finalidade, minimização, retenção, exportação, descarte, backup, acesso e resposta a incidentes documentados; avaliação institucional e LGPD antes de uso real.
   Evidência: documento aprovado e checklist de validação institucional.
3. Modularizar gradualmente app.js e core.js.
   Aceite: extrações pequenas, sem mudança de comportamento não testada.
   Evidência: mapa de módulos e suíte verde a cada PR.

## P3 — Preparação para uso operacional
- Testes de usabilidade com fluxo docente fictício.
- Testes em navegadores e dispositivos reais.
- Revisão de textos e documentos gerados.
- Plano de suporte, recuperação e contingência.

## Regra de homologação
O sucesso de Pages comprova apenas a publicação. A aplicação só pode avançar de protótipo após gates funcionais, privacidade, segurança, sincronização e validação institucional. Nenhum merge automático.
