# UNIVERSIDADE DE VASSOURAS --- CAMPUS UNIVERSITÁRIO SAQUAREMA

## ENGENHARIA DE SOFTWARE

### Práticas Extensionistas Integradoras

**BRUNO GOULART DOS SANTOS --- 202422712**

# Documentação da Integração: Branch bruno com main

**Prof. Diego Ramos Inácio**

**SAQUAREMA/RJ --- 2026**

------------------------------------------------------------------------

# Documentação da Integração: Branch bruno com main

## 1. Objetivo

Integrar as alterações desenvolvidas na branch `bruno` à estrutura da
branch `main`, mantendo os arquivos, documentos e funcionalidades que já
existiam exclusivamente na versão principal.

A integração foi feita em uma branch separada, revisada por meio de Pull
Request e incorporada à `main` pelo GitHub.

## 2. Informações do repositório

-   **Repositório:** https://github.com/PedroLSant/Saqua-Os
-   **Branch de origem:** `bruno`
-   **Branch de integração:** `integracao-bruno-main`
-   **Branch de destino:** `main`
-   **Pull Request:** #5 --- Integracao na main
-   **Commit da integração:** `ef444ab`
-   **Commit de merge na main:** `4cfeeae`

## 3. Preparação e criação dos backups

Antes de iniciar a integração, foi criado um backup da versão original
da pasta principal do projeto.

Foi realizada a comparação entre as branches:

``` bash
git diff --name-status origin/main origin/bruno
```

A comparação permitiu identificar arquivos modificados, renomeados e
exclusivos de cada versão.

A estratégia adotada foi preservar os arquivos exclusivos da `main` e
incorporar as alterações necessárias da branch `bruno`, evitando a
substituição completa da estrutura principal.

## 4. Preservação dos arquivos exclusivos da main

Durante a comparação, foram identificados arquivos que existiam
exclusivamente na versão principal.

Entre eles:

-   `MVP.pdf`
-   Arquivos da pasta `adm`
-   `cadastro/scriptcadastro.js`
-   `inicio_script.js`
-   Documentos PDF, diagramas e manuais do projeto.
-   Arquivos compactados e documentos de planejamento.

Esses arquivos foram preservados durante o processo de integração.

Também foram mantidos os documentos existentes na raiz do projeto, como:

-   `README.md`
-   `Manual_do_Usuario_SaquaOS.pdf`
-   `Plano_de_Testes_SaquaOS.pdf`
-   `Ajustes realizados.pdf`
-   Diagramas do sistema.
-   Planos de melhorias.

## 5. Backup das alterações locais com Git Stash

Antes de continuar, as alterações locais existentes na branch `bruno`
foram guardadas utilizando:

``` bash
git stash push -u -m "Backup antes da integracao bruno com main"
```

O stash preservou alterações relacionadas aos seguintes arquivos:

-   `login/login.html`
-   `login/style.css`
-   `recuperar_senha/recuperar_senha.html`
-   `recuperar_senha/style.css`

O conteúdo foi recuperado posteriormente para a estrutura da integração.

O stash foi mantido como cópia de segurança, sem ser removido.

## 6. Alterações incorporadas

Foram integrados quatro arquivos principais:

  -------------------------------------------------------------------------------------------
  Arquivo                                                 Alteração
  ------------------------------------------------------- -----------------------------------
  `SaquaOS quente/login/login.html`                       Inclusão do link "Esqueci minha
                                                          senha".

  `SaquaOS quente/login/style.css`                        Utilização do CSS atualizado da
                                                          branch bruno.

  `SaquaOS quente/recuperar_senha/recuperar_senha.html`   Criação da página de recuperação de
                                                          senha.

  `SaquaOS quente/recuperar_senha/style.css`              Estilização da página de
                                                          recuperação.
  -------------------------------------------------------------------------------------------

### 6.1. Tela de login

Foi mantido o CSS atualizado da branch `bruno`, conforme solicitado, sem
retornar ao estilo original da `main`.

Também foi incluído o link para recuperação de senha:

``` html
<a href="../recuperar_senha/recuperar_senha.html">Esqueci minha senha</a>
```

### 6.2. Página de recuperação de senha

Foi criada a pasta:

``` text
recuperar_senha/
    recuperar_senha.html
    style.css
```

A página contém um formulário de recuperação de senha e utiliza a função
`sendPasswordResetEmail` do Firebase Authentication.

O caminho de importação do arquivo `firebase.js` foi ajustado para
corresponder à estrutura final do projeto.

## 7. Criação do commit

Após conferir os arquivos, eles foram adicionados ao Git:

``` bash
git add "SaquaOS quente/login/login.html" "SaquaOS quente/login/style.css" "SaquaOS quente/recuperar_senha"
```

Foi criado o commit:

``` bash
git commit -m "Integracao na main"
```

Resultado:

``` text
ef444ab Integracao na main
```

## 8. Envio da branch de integração para o GitHub

A branch foi enviada ao repositório remoto:

``` bash
git push -u origin integracao-bruno-main
```

O envio foi concluído com sucesso.

A branch `integracao-bruno-main` ficou disponível no GitHub para revisão
antes da incorporação à `main`.

## 9. Criação e aprovação do Pull Request

Foi criado o Pull Request:

**Integracao na main --- PR #5**

-   **Branch de origem:** `integracao-bruno-main`
-   **Branch de destino:** `main`

Na descrição do Pull Request foram apresentados:

-   O objetivo da integração.
-   As alterações realizadas.
-   Os cuidados para preservar os arquivos da `main`.
-   A utilização de backup e Git Stash.
-   O commit de integração.

O GitHub indicou que as branches podiam ser mescladas automaticamente.

Após a revisão, o Pull Request foi integrado com sucesso.

Resultado apresentado pelo GitHub:

``` text
Pull request successfully merged and closed
```

Commit de merge:

``` text
4cfeeae
```

Assim, as alterações do commit `ef444ab` passaram a fazer parte da
branch `main`.

## 10. Atualização da branch main no computador

Após o merge, foi necessário atualizar a cópia local do projeto.

Foi executado:

``` bash
git fetch origin
```

Durante a configuração, foi identificado que o Git estava configurado
para buscar somente a branch `bruno`.

A configuração original era:

``` text
+refs/heads/bruno:refs/remotes/origin/bruno
```

Para permitir a atualização de todas as branches remotas, foi executado:

``` bash
git config --replace-all remote.origin.fetch "+refs/heads/*:refs/remotes/origin/*"
```

Em seguida:

``` bash
git fetch origin
```

A referência da `main` foi atualizada para o commit `4cfeeae`.

Como não existia uma branch local chamada `main`, ela foi criada a
partir do commit de merge:

``` bash
git switch -c main --no-track 4cfeeae
```

Depois, foi configurado o acompanhamento da branch remota:

``` bash
git branch --set-upstream-to=origin/main main
```

O Git confirmou:

``` text
branch 'main' set up to track 'origin/main'.
```

## 11. Conferências realizadas após a integração

Depois da atualização da `main`, foram realizadas conferências
utilizando PowerShell e Git.

### 11.1. Verificação do estado do Git

Comando:

``` bash
git status
```

Resultado:

``` text
On branch main

Your branch is up to date with 'origin/main'.

nothing to commit, working tree clean
```

Isso confirmou que a branch local estava sincronizada com o GitHub e não
possuía alterações pendentes.

### 11.2. Verificação da pasta de recuperação de senha

Comando:

``` powershell
Get-ChildItem ".\SaquaOS quente\recuperar_senha"
```

Foram encontrados:

``` text
recuperar_senha.html
style.css
```

### 11.3. Verificação do link na tela de login

Comando:

``` powershell
Select-String -Path ".\SaquaOS quente\login\login.html" -Pattern "Esqueci minha senha|recuperar_senha"
```

Resultado:

``` text
SaquaOS quente\login\login.html:49:

<a href="../recuperar_senha/recuperar_senha.html">Esqueci minha senha</a>
```

Isso confirmou que o link estava presente e apontava para o caminho
correto.

### 11.4. Verificação do histórico do CSS

Para confirmar que o CSS atualizado da branch `bruno` havia sido
incorporado, foi utilizado:

``` bash
git log -1 --oneline -- "SaquaOS quente/login/style.css"
```

Resultado:

``` text
ef444ab (origin/integracao-bruno-main, integracao-bruno-main) Integracao na main
```

Isso confirmou que o arquivo CSS foi incluído no commit de integração
`ef444ab`, posteriormente incorporado à `main` pelo Pull Request #5.

### 11.5. Verificação de duplicidade

Identificamos e removemos os seis arquivos sem funcionalidade das pastas
`modelo1`, `modelo2` e `modelo3`. A correção foi enviada ao GitHub.

## 12. Situação final

Ao término do procedimento:

-   A integração da branch `bruno` com a `main` foi concluída.
-   O Pull Request #5 foi mesclado e fechado.
-   A branch local `main` foi criada corretamente.
-   A branch local `main` foi configurada para acompanhar `origin/main`.
-   A versão atualizada do CSS da branch `bruno` foi mantida.
-   O link de recuperação de senha foi confirmado na tela de login.
-   A pasta `recuperar_senha` contém os arquivos HTML e CSS.
-   Os arquivos e documentos exclusivos da `main` foram preservados
    durante a integração.
-   O Git confirmou que a branch local estava atualizada e sem
    alterações pendentes.

## 13. Cópias de segurança

O stash criado antes da integração foi mantido:

``` text
stash@{0}: On bruno: Backup antes da integracao bruno com main
```

As branches utilizadas no processo também foram preservadas durante a
conclusão da integração.

A remoção dessas cópias de segurança não fez parte das etapas
executadas.

## 14. Observação sobre os testes

Esta documentação registra o procedimento de integração, os comandos
utilizados e as conferências realizadas nos arquivos e no histórico do
Git.

**Conclusão:** a integração foi concluída com sucesso por meio do Pull
Request #5. A branch `main` local está sincronizada com o GitHub,
preservando os arquivos existentes e recebendo as alterações
selecionadas da branch `bruno`.

A documentação da integração foi adicionada diretamente à branch main atualizada, por meio de commits separados para os formatos PDF e Markdown.”