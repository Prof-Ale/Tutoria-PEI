# Tutoria PEI: protótipo v0.2.9

Protótipo pessoal do Prof. Alê para acompanhar tutorados do PEI. Esta versão usa somente estudantes fictícios e serve para homologação da experiência, do cofre cifrado, do backup e da sincronização entre celular e laptop.

Não cadastre aluno real neste protótipo. A base real de 2027 deve começar limpa, em cofre novo, depois da homologação completa.

Estado em 24/12/2026: a v0.2.9 reúne correções de ciclo de vida e rotação de chaves, preservando senha única, unificação explícita, FIAP homologada, navegação móvel, conflito sem duplicação e exclusão lógica da PR #1. A limpeza de ciclo vira época sincronizável, resoluções de conflito ficam registradas, há caminho explícito de rotação após comprometimento com nova chave de dados e nova chave de recuperação, edição fica bloqueada durante a sincronização, outra aba bloqueia esta, o bloqueio limpa também selects e metadados, envelopes são validados antes de derivar chave, cópia antiga do Drive não volta no tempo sem aviso e o documento nasce fechado. A sincronização real nos dois sentidos entre laptop e celular foi confirmada por Alê em 24/12/2026, usando somente dados fictícios. Após os ajustes identificados na homologação, a versão v0.2.9 foi publicada na main; seus workflows de qualidade e de publicação do GitHub Pages concluíram com sucesso. A confirmação manual da sincronização não substitui a validação institucional, a revisão de privacidade nem os testes específicos de rotação de chaves e recuperação.

## Princípio central herdado da v0.2.3

Existe um único cofre, com uma única identidade, uma única senha, uma única chave de dados e uma única chave de recuperação.

- O primeiro aparelho cria o cofre e sincroniza com o Drive pessoal.
- O segundo aparelho entra pelo cofre existente do Drive.
- O segundo aparelho não cria demonstração nova, não semeia dados fictícios e não gera outra chave de recuperação.
- Celular e laptop mostram o mesmo código curto do cofre.
- Se houver mais de um arquivo remoto, conta errada, Client ID inválido ou identidade diferente, a sincronização comum para sem sobrescrever. Identidade diferente só pode ser resolvida pela unificação explícita descrita abaixo.

## O que já funciona

- Criação e abertura de cofre com senha e chave de recuperação real.
- Envelope v2 com chave de dados aleatória envolvida separadamente pela senha e pela chave de recuperação, usando PBKDF2 com 600 mil iterações nas novas proteções e AES-GCM com metadados autenticados nos envelopes novos. Cofres antigos v0.1 e v0.2 continuam abrindo com senha, e parâmetros fora de faixa segura são recusados antes da derivação.
- Identidade única do cofre no estado, no envelope e nos metadados do arquivo do Drive.
- Entrada do segundo aparelho pelo cofre existente do Drive, adotando a sessão remota e a mesma chave de recuperação.
- Painéis de recuperação com Mostrar senhas, indicador ao vivo de conferência, aviso de troca global da senha e preservação da chave em erro local de confirmação.
- Tela inicial com Mostrar senha, orientação de senha única, diagnóstico não secreto do envelope local e caminho guiado para aparelho desatualizado entrar pelo Drive com a mesma senha, sem redefinir.
- Normalização Unicode NFC para novas definições de senha e abertura compatível com acentos compostos ou decompostos, sem migração de envelope.
- Recuperação da cópia do Drive com a chave anotada quando a senha original foi esquecida: define nova senha, preserva identidade, chave de dados e chave de recuperação, mescla alterações locais e remotas e só envia depois das conferências de identidade e versão.
- Unificação explícita de cofres diferentes mantendo este aparelho: exige cofre local aberto com chave ativa, senha atual, arquivo remoto único, chave do outro aparelho para abrir a cópia remota e confirmação expressa da substituição. Não mescla registros remotos, preserva identidade, senha, chave de dados e chave de recuperação locais e confere o arquivo único após o envio.
- Sincronização transacional por candidato: em falha, o estado e a sessão locais anteriores são preservados.
- Proteção contra clique duplo, sincronização simultânea, múltiplos arquivos remotos, conta pareada vazia, identidade diferente e mudança concorrente no Drive.
- Estado visível de alterações pendentes de envio.
- Código curto do cofre para conferir se celular e laptop estão na mesma base.
- Bloqueio manual e automático após 5 minutos, com aviso 1 minuto antes, inclusive cancelando sincronização pendurada nesta aba. Ao bloquear, diálogos fecham e textos, selects, metadados e opt-ins legíveis são limpos da tela. Bloquear em uma aba bloqueia as outras abas abertas.
- Painel com alertas de cuidado: faltas seguidas, combinado vencido, convocação sem retorno, tutoria individual antiga, nota baixa, backup vencido e valorização pendente.
- Cadastro e edição de tutorado fictício, responsável, telefones, canal que mais funciona com a família, data de atualização do telefone, endereço restrito, sonho, Projeto de Vida, virtudes, pontos de atenção, protagonismo, plano de cuidado e observações.
- Presença na tutoria por data: presente, falta ou justificada, com nota curta observável opcional. Sem humor, gráfico ou etiqueta permanente.
- Registros estruturados em fato observado, relato, leitura do tutor como interpretação e próximo passo ou combinado.
- Busca de tutorados e registros por termos separados, com prefixo, ordem livre e sem depender de acento. Exemplo: `test sync` encontra `Teste Sync Laptop 2212`.
- Nota, faltas e tendência simples por componente entre bimestres vizinhos, sem nota de risco. O 5º conceito final pode ser lançado por componente e não entra na tendência como quinto bimestre.
- Ficha completa com linha do tempo.
- Tela Documentos com geração acumulativa individual ou de todos os tutorados, em PDF imprimível ou planilha XLSX local, para gestão filtrada ou tutor em versão de trabalho.
- Modelo FIAP, Ficha de Avaliação Individual do Aluno, em A4 paisagem, uma página por tutorado, individual ou todos, com disciplinas de EF ou EM, notas de 1º a 4º bimestre, 5º conceito, conceito final, observações, assinaturas, causas 1 a 16 e providências A a M marcadas por bimestre.
- Configuração da FIAP dentro do cofre cifrado: nome da escola, nome do tutor e listas editáveis de disciplinas EF e EM. O padrão é Escola a definir, porque a escola de 2027 ainda não está confirmada. Nenhum nome de escola de 2026 fica fixo no produto.
- Editor de FIAP por tutorado na tela Documentos, com etapa, número, conceito final, observações e marcações por bimestre. Etapa e número também aparecem no cadastro do tutorado.
- Histórico de gerações dentro do cofre cifrado, com versão sequencial, data, escopo, formato, destinatário, período de notas, contagens, referência à geração anterior comparável e identificação de itens novos, alterados ou removidos do recorte.
- Documento com capa, resumo geral quando todos, seção por tutorado, FE 1, acompanhamento, frequência na tutoria, notas de 1º a 4º bimestre, 5º conceito, registros permitidos e FE 2 coletiva, conforme blocos selecionados.
- Planilha XLSX gerada no aparelho, sem biblioteca externa, com abas Capa, Resumo, Tutorados, Frequência, Notas_5_conceito, Registros, FE2_Coletiva, FE1 por tutorado quando o bloco está selecionado e aba FIAP por tutorado quando o modelo FIAP ou o bloco FIAP está selecionado.
- Relatório para gestão e documento acumulativo fechados por padrão: nenhum bloco e nenhum registro começam marcados, e o documento nasce individual. Telefone do responsável só entra com marcação separada. `details` legado não entra automaticamente.
- Exportação e importação de backup cifrado, com validação de tamanho e parâmetros, bloqueio de backup de outro cofre e recusa de backup de ciclo anterior ao ciclo limpo atual.
- Mesclagem com preservação de versão divergente como conflito, sem duplicar o mesmo conflito em merge repetido, e tela de resolução lado a lado.
- Exclusão lógica já registrada no estado propaga no merge sem ressuscitar o tutorado em sincronização repetida.
- Arquivamento de ciclo letivo com download cifrado. A limpeza da base ativa só é liberada após confirmação expressa de arquivo salvo e cria uma época de ciclo sincronizável: sincronizar depois com cópia antiga não traz tutorados, registros, presença, notas, conflitos nem histórico do ciclo limpo. Resolução de conflito também fica registrada e não reabre pela cópia antiga.
- Rotação após comprometimento em Cofre e Drive: gera nova chave de dados e nova chave de recuperação, recifra o cofre, substitui a cópia do Drive e orienta apagar backups antigos, porque cópias antigas continuam legíveis por quem tinha a credencial antiga.
- Interface móvel sem estouro horizontal, com navegação em 3 colunas no celular, rótulos legíveis e alvos de toque de pelo menos 44 px.
- Service worker com navegação buscando rede primeiro e voltando ao cache quando offline. Arquivo único não tenta registrar service worker.
- Auditoria pré-GitHub local e `.gitignore` para cofres, backups e arquivos de ciclo.

## O que a v0.2.9 ainda não resolve

Estes itens continuam para versão futura ou homologação posterior:

- interface completa de exclusão individual de cada registro;
- presença e nota deduplicadas por chave natural;
- persistência local transacional ou com slot anterior;
- política completa de minimização, retenção, acesso, correção e exclusão;
- acessibilidade completa, instalação PWA comprovada e impressão física homologada;
- conferência do modelo FIAP gerado contra o uso real da nova escola, quando ela for conhecida;
- homologação física do PDF, da planilha e da impressão nos aparelhos do capitão;
- origem própria para a ferramenta: hoje a página publicada pode dividir a origem do GitHub Pages com outros projetos do mesmo usuário, e armazenamento do navegador é por origem compartilhada. A cifra protege o conteúdo, mas uma origem própria continua sendo a correção estrutural desse limite. A página declara uma política de segurança de conteúdo para os scripts conhecidos, sem inventar cabeçalho que o GitHub Pages não permite configurar aqui;
- uso com turma real.

## Testes automatizados

Rode:

```bash
node tests.mjs
node audit-pre-github.mjs .
```

A suíte v0.2.9 cobre o núcleo anterior e acrescenta regressões para:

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
- mudança concorrente no Drive com nova leitura e mesclagem;
- 5º conceito no documento sem entrar na tendência;
- documento da gestão sem telefone por padrão, endereço, restrito, leitura do tutor ou details legado;
- gerações acumulativas com versão, anterior comparável e novidades;
- merge repetido sem duplicar conflito já preservado;
- exclusão lógica propagada sem ressurreição;
- histórico de gerações preservado no merge e limpo no novo ciclo;
- XLSX como ZIP válido, com abas esperadas, FE1, FE2 e nota numérica;
- padrões FIAP EF e EM, disciplinas exatas, causas 1 a 16 e providências A a M;
- migração de estado antigo sem FIAP e sem configuração;
- marcações FIAP por bimestre, conceito final e observações;
- escola configurável, sem nome antigo fixo;
- FIAP individual e todos, com filtros de gestão;
- novidade após alterar FIAP ou configuração;
- XLSX com aba FIAP por tutorado, marcações X e nota numérica;
- HTML e CSS da FIAP com duas metades, quebra por tutorado e página A4 paisagem;
- recuperação do Drive com senha local divergente, mesclagem sem perda, nova senha, mesma identidade, mesma chave de dados e mesma chave de recuperação;
- entrada pelo Drive com chave de recuperação, sem seed e sem chave nova;
- chave errada, identidade diferente e falha de upload sem enviar nem alterar o estado local;
- painel de recuperação do Drive e limpeza dos campos sensíveis no bloqueio;
- unificação de cofres diferentes mantendo o local, sem mesclar registros remotos e preservando senha e chave locais;
- chave remota errada, múltiplos arquivos e cópia antiga sem recuperação sem envio na unificação;
- mudança concorrente segura relida e nova cópia que não abre com a mesma chave sem sobrescrever;
- falha de upload na unificação sem alterar estado ou sessão locais;
- painel de unificação com confirmação expressa, chave mantida em erro local e limpeza no bloqueio;
- recuperação no celular com a mesma senha visual em Unicode decomposto, entrada do laptop pelo Drive sem redefinir, substituição do envelope local, reabertura local e sincronização de volta mantendo wrap e senha;
- UI de senha única, Mostrar senha principal, aviso de recuperação e guia para aparelho desatualizado;
- limpeza de ciclo e resolução de conflito sem ressurreição pela cópia antiga, e importação de ciclo anterior recusada;
- exclusão lógica vencendo relógio adiantado, preservando a outra versão para revisão;
- rotação com nova chave de dados e nova recuperação, credenciais antigas recusadas inclusive em envelope remontado, e substituição da cópia do Drive sem mesclar a antiga;
- validação de envelope, tamanho, parâmetros e metadados autenticados, com PBKDF2 de 600 mil iterações nas novas proteções;
- recusa de cópia antiga do Drive abaixo da última revisão sincronizada;
- documento fechado por padrão e estado malformado saneado com quarentena contada;
- UI de rotação, bloqueio de edição durante sincronização, detecção de outra aba, prazo absoluto, troca de Client ID com confirmação e service worker sem guardar resposta de erro.

A suíte reconciliada tem 64 testes. Os testes usam Drive falso e dados fictícios. A sincronização real nos dois sentidos entre laptop e celular foi confirmada manualmente por Alê em 24/12/2026; os testes automatizados continuam sendo uma camada independente de regressão.

## Documentos acumulativos

Na tela Documentos, escolha:

1. Modelo: acompanhamento acumulativo ou FIAP.
2. Escopo: todos os tutorados ou individual.
3. Formato: PDF para imprimir ou salvar, ou planilha XLSX.
4. Destinatário: gestão, versão filtrada, ou tutor, versão de trabalho.
5. Notas até o bimestre desejado ou ano completo com 5º conceito.
6. Blocos do acompanhamento: FIAP, responsável, FE 1, acompanhamento, frequência, notas, registros e FE 2 coletiva. No modelo FIAP, os blocos do acompanhamento ficam desativados e sai somente a ficha.

A prévia mostra a próxima versão, contagens, arquivo que será gerado e novidades desde a geração anterior comparável. Comparável significa mesmo modelo, mesmo escopo, mesmo tutorado quando individual, mesmo destinatário, mesmo período de notas, mesmos blocos e mesmo opt-in de telefone. Alterações na FIAP ou na configuração da escola, tutor e disciplinas entram nas novidades da próxima geração comparável. O formato pode mudar sem perder a comparação.

Cada geração é acumulativa: ela inclui todos os dados permitidos até aquele momento, não somente o bimestre novo. O histórico fica dentro do cofre cifrado e sincroniza com a base. Versões anteriores não são apagadas pelo gerador. Ao arquivar e limpar o ciclo, o histórico da base ativa recomeça, porque o arquivo cifrado do ciclo anterior guarda o estado completo.

Para a gestão, o documento nasce filtrado: sem endereço, sem telefone por padrão, sem observações restritas, sem leitura do tutor, sem details legado e somente com registros compartilháveis. Telefone só entra com opt-in separado e bloco de responsável marcado. Para o tutor, os blocos selecionados podem incluir informações completas, inclusive restritas, com aviso de arquivo legível.

PDF e XLSX são arquivos legíveis fora do cofre. Confira a prévia, o destinatário e o nome do arquivo antes de compartilhar. O nome usa data, destinatário, escopo, período e versão. Para gestão, o nome individual não leva o nome do tutorado.


## FIAP

A FIAP usa somente os campos do modelo: escola, etapa, estudante, turma ou série, número, tutor, disciplinas, notas, 5º conceito, conceito final, observações, assinaturas, causas e providências. Telefone, endereço, registros restritos, leitura do tutor e details legado não entram na FIAP, nem na versão do tutor.

As listas padrão são as do modelo enviado pelo capitão: 18 disciplinas no Ensino Fundamental e 21 no Ensino Médio. Elas podem ser editadas na tela Documentos, uma por linha, e ficam guardadas no cofre cifrado. Ao limpar o ciclo, a configuração da escola, tutor e disciplinas é preservada para o próximo ciclo, mas tutorados, registros e histórico de gerações da base ativa são limpos conforme o fluxo de arquivamento.

No PDF, cada FIAP ocupa uma página A4 paisagem. Na planilha, cada tutorado ganha uma aba FIAP com as duas metades lado a lado: disciplinas e fechamento à esquerda, causas e providências à direita, com X nas marcações e notas numéricas quando o lançamento é numérico.

## Homologação da FIAP

O capitão homologou este roteiro em 23/12/2026 e relatou todos ok: individual, todos, PDF, XLSX, celular e bloqueio. Faça novas conferências somente com dados fictícios.

1. Abra a v0.2.9 local ou o arquivo único e crie ou abra a demonstração fictícia.
2. Confira a versão v0.2.9 depois de abrir o cofre.
3. Em Nota e frequência, lance um 5º conceito fictício e confira que ele aparece na ficha sem virar tendência.
4. Abra Documentos e gere PDF de todos para gestão. Confira capa, versão v1, resumo, FE 1, acompanhamento, frequência, notas com 5º conceito, registros compartilháveis e FE 2.
5. Gere XLSX de todos para gestão e abra a planilha. Confira as abas e se não há telefone, endereço, restrito ou leitura do tutor.
6. Crie um registro compartilhável fictício novo, volte a Documentos e confira a prévia da v2 com novidade identificada.
7. Gere documento individual para gestão e confira que o nome do arquivo não leva o nome do tutorado.
8. Gere versão do tutor somente para conferir o aviso e os blocos completos. Não compartilhe esse arquivo.
9. Em Documentos, confira a configuração da FIAP: Escola a definir, tutor e listas EF e EM. Troque para um nome fictício de escola, salve e confira a prévia.
10. Edite a FIAP de um tutorado fictício: etapa, número, conceito final, observações, uma causa e uma providência por bimestre. Salve.
11. Gere PDF FIAP de todos para gestão e confira uma página A4 paisagem por tutorado, duas metades, marcações, conceito final, observações e assinaturas, sem telefone ou endereço.
12. Gere XLSX FIAP e confira uma aba FIAP por tutorado, com X nas marcações e notas numéricas.
13. Altere uma marcação da FIAP e confira que a próxima prévia comparável mostra novidade.
14. Bloqueie o cofre e confira que prévia, histórico, configuração, editor da FIAP e área de impressão somem da tela.
15. No celular, confira a tela Documentos e o editor da FIAP sem corte à direita.


## Recuperação do cofre do Drive

Se a senha atual abre o cofre deste aparelho, mas não abre a cópia do Drive, a sincronização para e nada é enviado. Na tela Cofre e Drive aparece o painel **Recuperar cofre do Drive**. Digite a chave de recuperação anotada fora dos aparelhos, defina e confirme uma nova senha e toque em **Recuperar cofre do Drive e sincronizar**.

A ferramenta baixa o envelope cifrado, confere arquivo único e identidade, abre a cópia remota com a chave, mescla alterações locais e remotas, troca somente a proteção por senha e envia o mesmo cofre. A identidade, a chave de dados e a chave de recuperação continuam as mesmas. A senha original e a senha divergente deixam de abrir a cópia recuperada. Chave errada, identidade diferente, múltiplos arquivos ou falha de envio não alteram o estado local.

Na tela inicial, **Não lembro a senha do Drive, usar chave de recuperação** permite entrar no cofre existente e definir nova senha sem criar demonstração nem gerar outra chave. Use somente se a senha atual foi esquecida: a nova senha vira a senha única de todos os aparelhos, e a anterior deixa de abrir o Drive e os aparelhos sincronizados depois. No outro aparelho, entre pelo Drive com a nova senha, sem recuperação outra vez. Não envie senha nem chave de recuperação no chat.

Se **Abrir cofre deste aparelho** recusar a senha, mas o outro aparelho estiver sincronizado, confira com **Mostrar senha**. Se a senha digitada for a atual, a cópia local pode estar desatualizada: use **Entrar com cofre existente do Drive** com a mesma senha. Isso substitui o envelope local pelo íntegro, sem trocar a senha. Depois, bloquear e abrir localmente com a mesma senha deve funcionar.

## Unificação de cofres diferentes

Use somente quando a sincronização parar avisando que este aparelho e o Drive estão com cofres diferentes. Isso pode acontecer se o segundo aparelho criou uma demonstração própria em versão antiga, gerando outra identidade e outra chave.

No aparelho que deve continuar oficial, por exemplo o laptop, abra o cofre e entre em Cofre e Drive. No painel **Unificar cofres**, digite a chave de recuperação do outro aparelho, por exemplo a chave do celular, marque a confirmação de substituição e toque em **Unificar mantendo este aparelho**. A ferramenta baixa a cópia remota, abre essa cópia com a chave informada para provar posse e, somente depois disso, substitui o mesmo arquivo do Drive pelo cofre deste aparelho.

Registros que só existem na cópia remota não serão mesclados. A identidade, a senha, a chave de dados e a chave de recuperação deste aparelho continuam valendo. Chave errada, múltiplos arquivos, cópia antiga sem recuperação, mudança concorrente insegura ou falha de envio param sem confirmar substituição e preservam o cofre local. Depois da unificação, o outro aparelho deve entrar pelo cofre existente do Drive, sem criar demonstração nem chave nova. Não envie senha nem chave de recuperação no chat.

## Registro e roteiro de regressão da sincronização real

Faça somente com dados fictícios.

### No laptop

1. Abra a v0.2.9 publicada no laptop e confirme a versão visível depois de abrir o cofre.
2. Abra o cofre fictício existente ou crie a demonstração se este for o primeiro aparelho.
3. Confira em Cofre e Drive: versão visível, código do cofre e estado de envio.
4. Crie ou confira o tutorado fictício `Teste Sync Laptop 2212`, turma `TESTE`.
5. Sincronize com a conta Google pessoal e o Client ID já criado.
6. Anote somente o código curto do cofre mostrado na tela. Não anote senha nem chave na conversa.

### No celular

1. Abra o endereço publicado atualizado e confirme que a tela mostra v0.2.9 depois de abrir o cofre.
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
9. Se a senha local divergir da cópia do Drive, use o painel de recuperação do Drive e confira que a nova senha abre, as senhas antiga e divergente não abrem e a mesma chave continua válida.

## Publicação

Novas versões só devem ser publicadas após testes locais e autorização específica do capitão.

Checklist:

1. Rodar `node tests.mjs` e `node audit-pre-github.mjs .`. Erro da auditoria bloqueia a publicação.
2. Conferir que só entram código, documentação, testes e dados fictícios.
3. Publicar `index.html`, `styles.css`, `app.js`, `core.js`, `manifest.webmanifest`, `icon.svg` e `sw.js` na mesma pasta.
4. Confirmar cache `tutoria-pei-prototipo-v0.2.9` e arquivos com query `v=0.2.9`.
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
- `core.js`: identidade do cofre, dados fictícios, migração, alertas, tendência, relatório seletivo, documentos acumulativos, XLSX local, conflitos, mesclagem, criptografia e sincronização testável.
- `app.js`: interface, tela Documentos, PDF imprimível, cofre local, backup, entrada pelo Drive e sincronização com Google Drive pessoal.
- `manifest.webmanifest` e `sw.js`: base instalável e offline quando servido por HTTPS.
- `tests.mjs`: testes automatizados do núcleo e da sincronização com Drive falso.
- `audit-pre-github.mjs`: auditoria local antes de qualquer push.
- `build-single.mjs`: gera arquivo único de homologação sem service worker.
- `.gitignore`: bloqueio de cofres, backups e arquivos de ciclo.
