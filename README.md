# Tutoria PEI: protótipo v0.2.3

Protótipo pessoal do Prof. Alê para acompanhar tutorados do PEI. Esta versão usa somente estudantes fictícios e serve para homologação da experiência, do cofre cifrado, do backup e da sincronização entre celular e laptop.

Não cadastre aluno real neste protótipo. A base real de 2027 deve começar limpa, em cofre novo, depois da homologação completa.

Estado em 22/12/2026: a v0.2.3 foi construída após auditoria completa e publicada no GitHub Pages com autorização do capitão. A homologação real entre laptop e celular ainda está pendente.

## Princípio central da v0.2.3

Existe um único cofre, com uma única identidade, uma única chave de dados e uma única chave de recuperação.

- O primeiro aparelho cria o cofre e sincroniza com o Drive pessoal.
- O segundo aparelho entra pelo cofre existente do Drive.
- O segundo aparelho não cria demonstração nova, não semeia dados fictícios e não gera outra chave de recuperação.
- Celular e laptop mostram o mesmo código curto do cofre.
- Se houver mais de um arquivo remoto, conta errada, Client ID inválido ou identidade diferente, a sincronização para sem sobrescrever.

## O que já funciona

- Criação e abertura de cofre com senha e chave de recuperação real.
- Envelope v2 com chave de dados aleatória envolvida separadamente pela senha e pela chave de recuperação, usando PBKDF2 e AES-GCM. Cofres antigos v0.1 e v0.2 continuam abrindo com senha.
- Identidade única do cofre no estado, no envelope e nos metadados do arquivo do Drive.
- Entrada do segundo aparelho pelo cofre existente do Drive, adotando a sessão remota e a mesma chave de recuperação.
- Sincronização transacional por candidato: em falha, o estado e a sessão locais anteriores são preservados.
- Proteção contra clique duplo, sincronização simultânea, múltiplos arquivos remotos, conta pareada vazia, identidade diferente e mudança concorrente no Drive.
- Estado visível de alterações pendentes de envio.
- Código curto do cofre para conferir se celular e laptop estão na mesma base.
- Bloqueio manual e automático após 5 minutos, com aviso 1 minuto antes. Ao bloquear, diálogos fecham e textos legíveis são limpos da tela.
- Painel com alertas de cuidado: faltas seguidas, combinado vencido, convocação sem retorno, tutoria individual antiga, nota baixa, backup vencido e valorização pendente.
- Cadastro e edição de tutorado fictício, responsável, telefones, canal que mais funciona com a família, data de atualização do telefone, endereço restrito, sonho, Projeto de Vida, virtudes, pontos de atenção, protagonismo, plano de cuidado e observações.
- Presença na tutoria por data: presente, falta ou justificada, com nota curta observável opcional. Sem humor, gráfico ou etiqueta permanente.
- Registros estruturados em fato observado, relato, leitura do tutor como interpretação e próximo passo ou combinado.
- Busca de tutorados e registros por termos separados, com prefixo, ordem livre e sem depender de acento. Exemplo: `test sync` encontra `Teste Sync Laptop 2212`.
- Nota, faltas e tendência simples por componente entre bimestres vizinhos, sem nota de risco.
- Ficha completa com linha do tempo.
- Relatório para gestão fechado por padrão: nenhum bloco e nenhum registro começam marcados. Telefone do responsável só entra com marcação separada. `details` legado não entra automaticamente.
- Exportação e importação de backup cifrado, com bloqueio de backup de outro cofre quando as identidades são conhecidas.
- Mesclagem com preservação de versão divergente como conflito e tela de resolução lado a lado.
- Arquivamento de ciclo letivo com download cifrado. A limpeza da base ativa só é liberada após confirmação expressa de arquivo salvo.
- Interface móvel corrigida para evitar estouro horizontal, com ações compactas e alvos de toque maiores.
- Service worker com navegação buscando rede primeiro e voltando ao cache quando offline. Arquivo único não tenta registrar service worker.
- Auditoria pré-GitHub local e `.gitignore` para cofres, backups e arquivos de ciclo.

## O que a v0.2.3 ainda não resolve

Estes itens ficaram para a v0.2.4 ou homologação posterior:

- exclusão individual propagável, tombstones e barreira completa contra ressurreição após limpeza de ciclo;
- conflitos determinísticos que nunca retornam após resolução;
- presença e nota deduplicadas por chave natural;
- rotação completa de senha, chave de recuperação e chave de dados após comprometimento;
- validação forte de envelope e esquema importado;
- persistência local transacional ou com slot anterior;
- política completa de minimização, retenção, acesso, correção e exclusão;
- acessibilidade completa, instalação PWA comprovada e impressão física homologada;
- relatórios completos FE 1 e FE 2;
- uso com turma real.

## Testes automatizados

Rode:

```bash
node tests.mjs
node audit-pre-github.mjs .
```

A suíte v0.2.3 cobre o núcleo anterior e acrescenta regressões para:

- busca por termos, prefixo, ordem e acento;
- relatório fechado por padrão, telefone opcional e `details` legado bloqueado;
- validação de Client ID;
- segundo aparelho entrando pelo Drive sem duplicar;
- marcador do laptop chegando ao celular e registro do celular voltando ao laptop;
- mesma chave de recuperação válida após sincronizações alternadas;
- múltiplos arquivos remotos;
- conta pareada vazia;
- entrada sem cofre remoto;
- senha errada no cofre remoto;
- identidade diferente sem mistura de bases;
- falha parcial de upload sem alterar estado local;
- mudança concorrente no Drive com nova leitura e mesclagem.

Os testes usam Drive falso e dados fictícios. Eles não substituem a homologação real entre laptop e celular.

## Homologação real da v0.2.3

Faça somente com dados fictícios.

### No laptop

1. Abra a v0.2.3 publicada no laptop e confirme a versão visível.
2. Abra o cofre fictício existente ou crie a demonstração se este for o primeiro aparelho.
3. Confira em Cofre e Drive: versão v0.2.3, código do cofre e estado de envio.
4. Crie ou confira o tutorado fictício `Teste Sync Laptop 2212`, turma `TESTE`.
5. Sincronize com a conta Google pessoal e o Client ID já criado.
6. Anote somente o código curto do cofre mostrado na tela. Não anote senha nem chave na conversa.

### No celular

1. Abra o endereço publicado atualizado e confirme que a tela mostra v0.2.3.
2. Na tela inicial, digite a mesma senha do cofre do laptop.
3. Cole o mesmo Client ID usado no laptop.
4. Toque em Entrar com cofre existente do Drive.
5. Se já existir demonstração local no celular, confirme a substituição somente se ela for fictícia e descartável.
6. Escolha a conta Google pessoal.
7. Confira se o código do cofre é o mesmo do laptop.
8. Busque `test sync`, `sync teste` e `Sync`. O marcador deve aparecer uma única vez.
9. Confira se presenças, notas e registros fictícios não duplicaram.
10. Crie um registro fictício de volta no celular e sincronize.
11. No laptop, sincronize de novo e confira o registro de volta.
12. Abra o relatório para gestão e confirme que tudo começa desmarcado.
13. Abra uma ficha, bloqueie e confirme que a ficha não continua visível.
14. Confira se a tela do celular não corta conteúdo à direita.

Não envie senha, chave de recuperação, Client ID ou segredo para a conversa.

## Recuperação no navegador

Faça somente com a base fictícia:

1. Crie o cofre no primeiro aparelho e anote a chave fora do celular e do laptop.
2. Confirme a anotação, entre no painel e bloqueie.
3. Escolha esqueci a senha ou usar chave de recuperação.
4. Digite a chave e defina uma nova senha de teste.
5. Bloqueie e tente a senha antiga. Ela deve ser recusada.
6. Abra com a senha nova.
7. Bloqueie e recupere com a mesma chave, definindo outra senha de teste.
8. Depois de sincronizar, a mesma chave deve continuar abrindo a cópia do Drive.

## Publicação

Novas versões só devem ser publicadas após testes locais e autorização específica do capitão.

Checklist:

1. Rodar `node tests.mjs` e `node audit-pre-github.mjs .`. Erro da auditoria bloqueia a publicação.
2. Conferir que só entram código, documentação, testes e dados fictícios.
3. Publicar `index.html`, `styles.css`, `app.js`, `core.js`, `manifest.webmanifest`, `icon.svg` e `sw.js` na mesma pasta.
4. Confirmar cache `tutoria-pei-prototipo-v0.2.3` e arquivos com query `v=0.2.3`.
5. Abrir no laptop e no celular, confirmar versão visível e código do cofre.
6. Repetir marcador ida e volta somente com dados fictícios.
7. Só depois da homologação completa criar o cofre real limpo de 2027.

## Como abrir localmente

Sirva a pasta por HTTP local:

```bash
python3 -m http.server 8765
```

Depois abra `http://localhost:8765` no navegador.

O arquivo único de homologação serve para conferir interface e fluxo local. A entrada pelo Drive exige endereço web autorizado no Google Cloud, portanto a homologação completa entre aparelhos deve ser feita no endereço publicado após autorização.

## Google Drive pessoal

A ferramenta é do Prof. Alê, não da SEDUC. A sincronização usa a conta Google pessoal dele, com verificação em duas etapas, e nenhum compartilhamento com a SEDUC.

A permissão solicitada é `https://www.googleapis.com/auth/drive.appdata`, restrita à pasta oculta de dados deste aplicativo. O arquivo sincronizado é o cofre cifrado. Sem a senha do cofre, o Drive não revela os registros.

O Client ID é identificador do aplicativo, não é senha e não abre o cofre. Mesmo assim, ele deve ser colado diretamente na ferramenta, sem passar pela conversa. Segredo de cliente não é usado pelo navegador e nunca deve ser enviado ao chat.

## Auditoria pré-GitHub

Antes de qualquer push em repositório público, rode:

```bash
node audit-pre-github.mjs .
```

O script procura nomes fictícios de demonstração, possíveis telefones e arquivos ou conteúdo de cofre. Erro bloqueia o push. Aviso só é aceitável em seed e testes fictícios, depois de revisão manual. O `.gitignore` bloqueia padrões de cofre, backup e arquivo de ciclo, mas ele não substitui a auditoria.

## Arquivos

- `index.html`: estrutura das telas.
- `styles.css`: visual responsivo e impressão.
- `core.js`: identidade do cofre, dados fictícios, migração, alertas, tendência, relatório seletivo, conflitos, mesclagem, criptografia e sincronização testável.
- `app.js`: interface, cofre local, backup, entrada pelo Drive e sincronização com Google Drive pessoal.
- `manifest.webmanifest` e `sw.js`: base instalável e offline quando servido por HTTPS.
- `tests.mjs`: testes automatizados do núcleo e da sincronização com Drive falso.
- `audit-pre-github.mjs`: auditoria local antes de qualquer push.
- `build-single.mjs`: gera arquivo único de homologação sem service worker.
- `.gitignore`: bloqueio de cofres, backups e arquivos de ciclo.
