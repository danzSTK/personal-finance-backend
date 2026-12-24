# Backend CI — Requisitos

## Objetivo

Criar a primeira fase da automacao associada a issue 38: uma pipeline de integracao continua que valide o backend antes de merge ou promocao para deploy.

## Contexto

- Issue de origem: GitHub #38.
- O backend usa Node.js 24, NestJS, Jest, PostgreSQL, Redis e Testcontainers.
- O deploy automatizado, a infraestrutura NGINX e os respectivos rollbacks permanecem em fases posteriores.

## Escopo

- Executar CI em todo pull request e push direcionados a `develop` e `main`, sem filtro de caminho.
- Decidir por arquivos alterados quais categorias (`api`, `relay`, `web`) precisam de jobs.
- Validar o frontend (`web/`) com lint, testes em execucao unica e build.
- Publicar um check agregado `CI`, que sempre reporta, para uso como check obrigatório.
- Validar o título da PR (`PR title`), que define a versão do produto no squash.
- Validar pull requests de atualização criadas pelo Dependabot em qualquer ecossistema configurado.
- Permitir execucao manual.
- Nao executar jobs pesados para alteracoes somente de documentacao ou de arquivos fora das categorias.
- Validar formatacao, lint, tipos e build.
- Executar testes unitarios com cobertura, E2E e integracao.
- Validar a configuracao Docker Compose usada pelo backend.
- Construir a imagem de producao pelo `api/Dockerfile`.
- Executar um smoke test com PostgreSQL, Redis, API e worker em containers.
- Executar migrations pela imagem construida antes de iniciar a aplicacao.
- Validar liveness e readiness da API e o health check do worker.
- Cancelar execucoes obsoletas da mesma referencia.
- Usar permissoes somente de leitura no repositorio.

## Fora Do Escopo

- Publicar imagem Docker em registry.
- Executar migrations em ambiente remoto.
- Implantar API, worker ou NGINX.
- Configurar credenciais, GitHub Environments, health pos-deploy ou rollback.
- Reprovar a pipeline por percentual minimo de cobertura.

## Requisitos Funcionais

1. WHEN um pull request apontar para `develop` ou `main`, THE SYSTEM SHALL iniciar a pipeline de CI e executar os jobs das categorias cujos arquivos mudaram.
2. WHEN houver push em `develop` ou `main`, THE SYSTEM SHALL iniciar a pipeline de CI e executar os jobs das categorias cujos arquivos mudaram.
3. WHEN a execucao manual for solicitada, THE SYSTEM SHALL iniciar a pipeline sem depender de alteracoes de arquivos.
4. WHEN houver uma execucao mais recente para a mesma referencia, THE SYSTEM SHALL cancelar a execucao anterior.
5. WHEN formatacao, lint, tipos ou build falharem, THE SYSTEM SHALL reprovar o job de qualidade.
6. WHEN um teste unitario, E2E ou de integracao falhar, THE SYSTEM SHALL reprovar o job correspondente.
7. IF somente Markdown, documentacao ou arquivos fora das categorias forem alterados, THEN os jobs de verificacao devem ser pulados e o check `CI` deve passar.
8. WHEN a configuracao Compose for invalida ou a imagem nao puder ser construida, THE SYSTEM SHALL reprovar o job de containers.
9. WHEN a imagem for construida, THE SYSTEM SHALL executar as migrations por essa imagem antes de iniciar API e worker.
10. WHEN API e worker iniciarem, THE SYSTEM SHALL exigir liveness e readiness saudaveis da API e health check saudavel do worker.
11. WHETHER o smoke test passe ou falhe, THE SYSTEM SHALL registrar diagnosticos em falha e remover containers, redes e volumes criados pela execucao.
12. WHEN qualquer workflow, script ou compose da CI do repositório for alterado, THE SYSTEM SHALL executar as categorias `api`, `relay` e `web` antes do merge.
13. WHEN `.github/dependabot.yml` for alterado, THE SYSTEM SHALL executar as categorias `api`, `relay` e `web` antes do merge.
14. WHEN nao houver base confiavel de comparacao (execucao manual, `before` zerado ou desconhecido, falha do git), THE SYSTEM SHALL executar todas as categorias.
15. THE SYSTEM SHALL publicar sempre o check `CI`, que reprova se `Detect changes` falhar, se algum job falhar ou for cancelado, ou se um job for pulado embora sua categoria tenha mudado.
16. WHEN o titulo de uma PR para `develop` ou `main` nao seguir Conventional Commits, THE SYSTEM SHALL reprovar o check `PR title` com a correcao esperada.
17. WHEN `feat`, `fix` ou `perf` forem usados sem nenhum arquivo de produto alterado, ou com escopo de trabalho fora do produto, THE SYSTEM SHALL reprovar o check `PR title`.
18. WHEN `docs`, `test`, `ci` ou `style` alterarem arquivos de produto, ou o titulo usar `!`, THE SYSTEM SHALL apenas avisar.
19. WHEN arquivos de `web/` (exceto Markdown, `web/docs/`, instrucoes e skills de agentes) forem alterados, THE SYSTEM SHALL executar o job `Web quality`.

## Casos Limite

- Os jobs devem permanecer independentes para que uma falha de qualidade nao esconda o resultado das suites de teste.
- Os testes de integracao devem usar Docker/Testcontainers sem depender de servicos persistentes no runner.
- O smoke test deve usar somente valores ficticios e nao pode depender de secrets ou servicos externos.
- A execucao deve permanecer isolada de outros projetos Compose por nome de projeto e portas efemeras.
- Uma falha de startup deve preservar logs nos logs do job antes do cleanup.
- Alteracoes em qualquer workflow ou na configuracao do Dependabot devem executar as categorias `api`, `relay` e `web`.
- Um job pulado por `if:` conta como sucesso para uma ruleset; por isso os checks exigidos sao `CI` e `PR title`, e os nomes dos jobs existentes nao mudam.
- `develop` recebe o commit da release por push direto; `CI` e `PR title` precisam reportar tambem no push para `main`, ou a ruleset bloqueia a sincronia.
- Titulo de PR e entrada nao confiavel: nao pode injetar comandos de workflow nem ser interpolado em `run:`.

## Criterios De Aceite

- O workflow existe em `.github/workflows/backend-ci.yml`.
- Os comandos executados correspondem aos scripts versionados em `api/package.json`.
- `format:check`, `lint:check`, `typecheck`, `build`, testes unitarios, E2E e integracao passam no baseline.
- Docker Compose e Dockerfile sao validados por um smoke test que sobe API e worker com dependencias reais.
- As migrations executam pela imagem e os health checks de API e worker passam.
- O workflow nao contem secrets nem permissoes de escrita.
- Os scripts `.github/scripts/*.sh` passam em ShellCheck e em `bash .github/scripts/tests/run.sh`.
- `CI` e `PR title` sao os unicos checks exigidos nas rulesets de `develop` e `main`.
