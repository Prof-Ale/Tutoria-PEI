# Tutoria PEI: protótipo v0.2.2

Protótipo pessoal do Prof. Alê para acompanhar tutorados do PEI. Esta versão usa somente estudantes fictícios e serve para homologação da experiência, do cofre cifrado e do fluxo de backup.

Não cadastre aluno real neste protótipo. A base real de 2027 deve começar limpa, em cofre novo, depois da homologação.

## O que já funciona

- Criação e abertura de cofre com senha e chave de recuperação real.
- Envelope v2 com chave de dados aleatória envolvida separadamente pela senha e pela chave de recuperação, usando PBKDF2 e AES-GCM. Cofres antigos v0.1 e v0.2 continuam abrindo com senha.
- Confirmação obrigatória de anotação da chave fora do celular e do laptop antes de salvar cofre novo. Fluxo de recuperação permite abrir com a chave e definir nova senha, mantendo a mesma chave válida.
- Botão Encerrar dia quando há alteração no dia: copia resumo de pendências e bloqueia, com resumo legível para cópia manual se a área de transferência falhar.
- Bloqueio manual e bloqueio automático após 5 minutos sem uso.
- Painel com alertas de cuidado: faltas seguidas, combinado vencido, convocação sem retorno, tutoria individual antiga, nota baixa, backup vencido e valorização pendente quando não há registro positivo há 30 dias.
- Cadastro e edição de tutorado fictício, responsável, telefones, canal que mais funciona com a família, data de atualização do telefone, endereço restrito, sonho, Projeto de Vida, virtudes, pontos de atenção, protagonismo, plano de cuidado e observações.
- Presença na tutoria por data: presente, falta ou justificada, com nota curta observável opcional por tutorado e data. Sem humor, gráfico ou etiqueta permanente.
- Registros de tutoria individual e coletiva, conversa, ocorrência, contato com responsável, convocação, reunião, busca ativa, encaminhamento e positivo ou valorização.
- Botão Inserir estrutura acolhedora para contato com responsável e busca ativa. Ele preenche esqueleto editável e nunca envia mensagem.
- Registro estruturado em fato observado, relato, leitura do tutor como interpretação e próximo passo ou combinado, com compatibilidade com o campo legado `details`.
- Nota, faltas e tendência simples por componente entre bimestres vizinhos, sem nota de risco.
- Ficha completa com linha do tempo.
- Prévia seletiva do resumo para gestão, com caixas por bloco e por registro compartilhável. Registros restritos, endereço, observações e leitura do tutor nunca entram.
- Exportação e importação de backup cifrado.
- Mesclagem de backup com preservação de versão divergente como conflito e tela de resolução lado a lado: copiar trecho recebido, manter versão local, manter versão recebida, unir textos ou descartar conflito após copiar o trecho.
- Arquivamento de ciclo letivo com download cifrado `tutoria-pei-2027-arquivo.json`. A limpeza da base ativa só é liberada após confirmação expressa de arquivo salvo e confirmação final. O arquivo baixado não é apagado.
- Auditoria pré-GitHub local com `audit-pre-github.mjs` e `.gitignore` para cofres, backups e arquivos de ciclo.
- Migração automática de estado da v0.1 para o esquema 2 ao abrir, importar ou mesclar.
- Código de sincronização com a pasta oculta de dados do aplicativo no Google Drive pessoal, aguardando Client ID OAuth e endereço web autorizado para teste real.

## Revisão v0.2.2

- A busca de registros lê diretamente fato, relato, leitura do tutor, próximo passo e `details` legado, com ou sem acento. Ela também encontra texto que esteja somente na versão preservada de um conflito de evento.
- A normalização de estado alcança eventos ativos e `preservedVersion` de conflitos. Abertura, recuperação, importação, mesclagem e sincronização continuam passando por normalização.
- O teste automatizado de recuperação cria cofre, recupera com a chave, troca a senha e confirma três resultados: senha antiga recusada, senha nova aceita e mesma chave ainda válida.
- O teste de migração abre cofre legado, gera envelope v2 com chave de recuperação e confirma que os dados fictícios continuam acessíveis por senha e pela chave.
- O service worker é registrado como `./sw.js`, sem query. Cache e arquivos versionados usam `0.2.2`. Se o registro falhar, o console mostra aviso de desenvolvimento e a ferramenta continua utilizável sem instalação offline.

## Homologação real da recuperação no navegador

Faça somente com a base fictícia:

1. Recomece a demonstração e crie o cofre com uma senha de teste.
2. Anote a chave de recuperação fora do celular e do laptop. Não envie a chave para ninguém.
3. Confirme a anotação, entre no painel e bloqueie o cofre.
4. Escolha a opção de esqueci a senha ou usar chave de recuperação.
5. Digite a chave anotada e defina uma nova senha de teste.
6. Bloqueie de novo e tente a senha antiga. Ela deve ser recusada.
7. Abra com a senha nova e confira os tutorados fictícios.
8. Bloqueie mais uma vez e recupere com a mesma chave, definindo outra senha de teste. A chave deve continuar válida.
9. Anote qualquer tela confusa, sem copiar senha ou chave para a conversa.

## Checklist de publicação futura

Ainda não publicar nesta etapa. Quando Alê autorizar um endereço web:

1. Rodar `node tests.mjs` e `node audit-pre-github.mjs .`. Erro da auditoria bloqueia a publicação.
2. Conferir manualmente que só entram código, documentação, testes e dados fictícios. Nenhum JSON de cofre, backup ou arquivo de ciclo.
3. Publicar `index.html`, `styles.css`, `app.js`, `core.js`, `manifest.webmanifest`, `icon.svg` e `sw.js` na mesma pasta.
4. Confirmar no endereço publicado que `sw.js` responde sem erro e que o cache ativo é `tutoria-pei-prototipo-v0.2.2`.
5. Abrir em janela anônima, criar cofre fictício, bloquear, reabrir e testar recuperação.
6. Testar celular e laptop somente com dados fictícios antes de configurar o Drive.
7. Autorizar no Google Cloud somente a origem exata publicada e testar a sincronização cifrada com a base fictícia.
8. Só depois da homologação completa criar o cofre real limpo de 2027.

## O que ainda não está homologado

- Sincronização real com Google Drive. O código está preparado, mas depende de projeto no Google Cloud, Client ID OAuth e publicação em endereço autorizado.
- Instalação como aplicativo no celular e no laptop.
- Uso com turma real.
- Homologação visual completa em navegador real e impressão física.
- Relatórios completos FE 1 e FE 2.
- Publicação em repositório. Nenhum repositório foi criado nesta etapa.

## Como abrir localmente

Sirva a pasta por HTTP local, porque módulos JavaScript e service worker não funcionam bem direto do arquivo:

```bash
python3 -m http.server 8765
```

Depois abra `http://localhost:8765` no navegador.

Na primeira abertura, crie uma senha de demonstração com pelo menos 8 caracteres. Anote a chave de recuperação fora dos aparelhos, confirme a anotação e só então entre. Nas aberturas seguintes, use a senha. Para testar a recuperação, bloqueie, escolha usar chave de recuperação e defina uma nova senha de demonstração.

## Roteiro de homologação do capitão

1. Criar o cofre com uma senha de demonstração.
2. Abrir o painel e conferir os alertas.
3. Abrir a ficha de um tutorado fictício.
4. Marcar presença, falta e justificada na tela de Presença.
5. Criar um registro preenchendo fato, relato, leitura do tutor e próximo passo. Conferir as quatro vozes separadas na linha do tempo.
6. Criar um registro positivo e conferir o alerta de valorização dos demais tutorados fictícios.
7. Registrar notas em bimestres vizinhos e conferir a tendência por componente, sem nota de risco.
8. Abrir a prévia do resumo, desmarcar blocos e registros, e confirmar que restrito, endereço, observações e leitura do tutor não aparecem.
9. Exportar o backup cifrado e abrir o arquivo para confirmar que nomes não aparecem em texto legível.
10. Bloquear e tentar abrir com senha errada. Deve recusar.
11. Abrir com a senha correta e confirmar que os dados voltaram.
12. Importar o backup exportado e confirmar a mesclagem.
13. Na Presença, salvar uma nota observável curta e conferir na ficha.
14. Criar contato com responsável usando Inserir estrutura acolhedora e editar o esqueleto antes de salvar.
15. Usar Encerrar dia, colar o resumo em um editor de texto e confirmar o bloqueio.
16. Bloquear, recuperar com a chave anotada e definir nova senha de demonstração.
17. Baixar o arquivo do ciclo, confirmar que salvou e só então testar a limpeza da base ativa fictícia.
18. Anotar o que ficou lento, confuso ou faltando no uso real de tutoria.

## Google Drive pessoal: próximo passo técnico

A ferramenta é do Prof. Alê, não da SEDUC. A sincronização deve usar a conta Google pessoal dele, com verificação em duas etapas, e nenhum compartilhamento com a SEDUC.

Para testar a sincronização automática:

1. Publicar o código em um endereço web sob controle do Prof. Alê, por exemplo GitHub Pages em repositório dele.
2. Criar um projeto no Google Cloud com a conta pessoal.
3. Ativar a Google Drive API.
4. Criar credencial OAuth do tipo aplicativo web.
5. Autorizar a origem exata do endereço publicado.
6. Colar o Client ID na tela Cofre e Drive.
7. Sincronizar primeiro com dados fictícios, no celular e no laptop.
8. Só depois da homologação criar o cofre real limpo de 2027.

A permissão solicitada é `https://www.googleapis.com/auth/drive.appdata`, restrita à pasta oculta de dados deste aplicativo. O arquivo sincronizado é o cofre cifrado. Sem a senha do cofre, o Drive não revela os registros.

## Auditoria pré-GitHub

Antes de qualquer push em repositório público, rode:

```bash
node audit-pre-github.mjs .
```

O script procura nomes fictícios de demonstração, possíveis telefones e arquivos ou conteúdo de cofre. Erro bloqueia o push. Aviso só é aceitável em seed e testes fictícios, depois de revisão manual. O `.gitignore` bloqueia padrões de cofre, backup e arquivo de ciclo, mas ele não substitui a auditoria.

## Arquivos

- `index.html`: estrutura das telas.
- `styles.css`: visual responsivo e impressão.
- `core.js`: dados fictícios, migração, alertas, tendência, relatório seletivo, conflitos, mesclagem e criptografia.
- `app.js`: interface, cofre local, backup e sincronização Drive preparada.
- `manifest.webmanifest` e `sw.js`: base instalável e offline quando servido por HTTPS.
- `tests.mjs`: testes automatizados do núcleo.
- `audit-pre-github.mjs`: auditoria local antes de qualquer push.
- `.gitignore`: bloqueio de cofres, backups e arquivos de ciclo.
