# Changelog

## [0.4.4](https://github.com/danzSTK/personal-finance-backend/compare/v0.4.3...v0.4.4) (2026-12-26)


### Bug Fixes

* **deps:** corrige vulnerabilidades das dependências do frontend ([#211](https://github.com/danzSTK/personal-finance-backend/issues/211)) ([c896722](https://github.com/danzSTK/personal-finance-backend/commit/c896722439cb57eed92ee2b63f226980fbd68b94))
* **transactions:** busca em todo o período e impede trocar o tipo na edição ([#221](https://github.com/danzSTK/personal-finance-backend/issues/221)) ([7188fc6](https://github.com/danzSTK/personal-finance-backend/commit/7188fc6c752955718ce32e58155691f3a7d89941))
* **web:** explica o link de confirmação incompleto e tira os avisos de cima do botão salvar ([#222](https://github.com/danzSTK/personal-finance-backend/issues/222)) ([3c697b2](https://github.com/danzSTK/personal-finance-backend/commit/3c697b2a870cbb45b4483e8afa68b5b3a126e915))
* **web:** mantém a sessão com a api fora do ar e leva à página pedida depois do login ([#214](https://github.com/danzSTK/personal-finance-backend/issues/214)) ([944b227](https://github.com/danzSTK/personal-finance-backend/commit/944b2277fcb33785f3153ffca50be6484b4527a0))

## [0.4.3](https://github.com/danzSTK/personal-finance-backend/compare/v0.4.2...v0.4.3) (2026-12-22)


### Bug Fixes

* **ci:** isola environment do sefaz-relay, adiciona Trivy na CI e atualiza parse5 ([#199](https://github.com/danzSTK/personal-finance-backend/issues/199)) ([b5db983](https://github.com/danzSTK/personal-finance-backend/commit/b5db98327f2509b48baf53814e3b76d1130a3b64))

## [0.4.2](https://github.com/danzSTK/personal-finance-backend/compare/v0.4.1...v0.4.2) (2026-12-17)


### Features

* **security:** endurecimento de sessões, JWT, Swagger, supply chain e imagem de runtime ([#194](https://github.com/danzSTK/personal-finance-backend/issues/194)) ([95282fe](https://github.com/danzSTK/personal-finance-backend/commit/95282fe39e40f1cc74475ef87e2c51fe1282201f))


### Bug Fixes

* correções de segurança, resiliência do banco e validação de contratos ([#193](https://github.com/danzSTK/personal-finance-backend/issues/193)) ([6202355](https://github.com/danzSTK/personal-finance-backend/commit/6202355f8ed686687c3b18995609cd41a333f27e))


### Miscellaneous Chores

* **release:** força release v0.4.2 ([339d9ed](https://github.com/danzSTK/personal-finance-backend/commit/339d9ede4303862cfb86e5c9ffb1205e162ee5c8))

## [0.4.1](https://github.com/danzSTK/personal-finance-backend/compare/v0.4.0...v0.4.1) (2026-12-09)


### Bug Fixes

* **ci:** adiciona 5 novos CVEs upstream de tar@7.5.22 do npm global no .trivyignore ([#167](https://github.com/danzSTK/personal-finance-backend/issues/167)) ([131f746](https://github.com/danzSTK/personal-finance-backend/commit/131f74672ea954aa786b04947bd400225d528a1a))

## [0.4.0](https://github.com/danzSTK/personal-finance-backend/compare/v0.3.0...v0.4.0) (2026-12-09)


### Features

* **budgets:** implementar orçamentos mensais, pacing e painel Safe-to-Spend ([#159](https://github.com/danzSTK/personal-finance-backend/issues/159)) ([14c98cc](https://github.com/danzSTK/personal-finance-backend/commit/14c98ccb9b77c91c3ba634874ea3b1088d1040a4))
* **categories:** implementa subcategorias em 2 niveis e filtro hierarquico de transacoes ([#158](https://github.com/danzSTK/personal-finance-backend/issues/158)) ([f022442](https://github.com/danzSTK/personal-finance-backend/commit/f02244266f87fb69700052e3cc1cdc2bf7a5d44c))

## [0.3.0](https://github.com/danzSTK/personal-finance-backend/compare/v0.2.0...v0.3.0) (2026-12-02)


### Features

* **docs:** adiciona skill modular-documentation e instrucoes locais em modulos ([#128](https://github.com/danzSTK/personal-finance-backend/issues/128)) ([#129](https://github.com/danzSTK/personal-finance-backend/issues/129)) ([6141aee](https://github.com/danzSTK/personal-finance-backend/commit/6141aee3d6bfb7abe0d1e385c9efe0127c96828d))
* **fiscal-notes:** leitura e importação de NFC-e (SEFAZ-CE) vinculada a despesas ([#144](https://github.com/danzSTK/personal-finance-backend/issues/144)) ([#146](https://github.com/danzSTK/personal-finance-backend/issues/146)) ([223f94d](https://github.com/danzSTK/personal-finance-backend/commit/223f94de3b709179eb2e305eddf671717408c3df))
* **fiscal-notes:** support SEFAZ-PI (UF 22), SEFAZ BR Relay, and multi-UF matrix ([#149](https://github.com/danzSTK/personal-finance-backend/issues/149)) ([b0eb891](https://github.com/danzSTK/personal-finance-backend/commit/b0eb891e6852bafe3a9212778d39372e0e92486c))
* **observability:** implantar fundacao transversal de observabilidade ([#143](https://github.com/danzSTK/personal-finance-backend/issues/143)) ([#145](https://github.com/danzSTK/personal-finance-backend/issues/145)) ([1186d01](https://github.com/danzSTK/personal-finance-backend/commit/1186d01a8d2242d5d33d144210bc7f6473b73c99))
* **platform:** conclui contracts de compatibilidade da v0.3.0 e estado de leitura do changelog ([#153](https://github.com/danzSTK/personal-finance-backend/issues/153)) ([1213ba3](https://github.com/danzSTK/personal-finance-backend/commit/1213ba3a535535ecc9364baf4b7bcb25a2ee1cea))
* **transactions:** adiciona reajuste automático de saldo por saldo alvo ([#142](https://github.com/danzSTK/personal-finance-backend/issues/142)) ([2c40ad9](https://github.com/danzSTK/personal-finance-backend/commit/2c40ad937cd280c52434bd33172df647f09cf15c))
* **transactions:** galeria de anexos com bucket privado, presigned URLs e BullMQ ([#131](https://github.com/danzSTK/personal-finance-backend/issues/131)) ([#132](https://github.com/danzSTK/personal-finance-backend/issues/132)) ([9a08298](https://github.com/danzSTK/personal-finance-backend/commit/9a082983d89cd02f544f498b5166f112599c821d))


### Bug Fixes

* **deps:** atualiza dependencias para corrigir vulnerabilidades high e critical ([4381a4c](https://github.com/danzSTK/personal-finance-backend/commit/4381a4ca1cdb7b7fe73dde4a4cbd1f92d927d437))

## [0.2.0](https://github.com/danzSTK/personal-finance-backend/compare/v0.1.3...v0.2.0) (2026-10-15)


### Features

* **accounts:** adiciona templates visuais de contas ([#92](https://github.com/danzSTK/personal-finance-backend/issues/92)) ([c257a69](https://github.com/danzSTK/personal-finance-backend/commit/c257a69ade3c9f066699ee8fd802c508dd9df3dc)), closes [#91](https://github.com/danzSTK/personal-finance-backend/issues/91)
* **auth:** implementa alteração segura de senha ([f5ca0da](https://github.com/danzSTK/personal-finance-backend/commit/f5ca0da4865145f86c808272b75926390fddd701))
* **auth:** redefine reenvio de verificação de e-mail ([#85](https://github.com/danzSTK/personal-finance-backend/issues/85)) ([59fafe4](https://github.com/danzSTK/personal-finance-backend/commit/59fafe4123662b0a3aa87b0497784640b70b5459))
* **auth:** vincula credenciais ao email principal ([#89](https://github.com/danzSTK/personal-finance-backend/issues/89)) ([6434858](https://github.com/danzSTK/personal-finance-backend/commit/6434858fda5e45f11f953377894fea4e84df653d)), closes [#79](https://github.com/danzSTK/personal-finance-backend/issues/79)
* **platform:** suporte a postgresql interno no compose com POSTGRES_SSL ([#120](https://github.com/danzSTK/personal-finance-backend/issues/120)) ([f02ea55](https://github.com/danzSTK/personal-finance-backend/commit/f02ea55066900a5667928c2d60ac04fa9001fabf))


### Bug Fixes

* **auth:** limita senhas a 72 bytes UTF-8 ([#81](https://github.com/danzSTK/personal-finance-backend/issues/81)) ([d47e0cf](https://github.com/danzSTK/personal-finance-backend/commit/d47e0cf6fd6075fe24913ae66d94393553b6826f))

## [0.1.3](https://github.com/danzSTK/personal-finance-backend/compare/v0.1.2...v0.1.3) (2026-07-22)


### Bug Fixes

* **cd:** corrige chamada do tailscale ssh ([#48](https://github.com/danzSTK/personal-finance-backend/issues/48)) ([2fbdb7c](https://github.com/danzSTK/personal-finance-backend/commit/2fbdb7c93387e1768e384d96130567c20b4b76ab))

## [0.1.2](https://github.com/danzSTK/personal-finance-backend/compare/v0.1.1...v0.1.2) (2026-07-22)


### Bug Fixes

* **cd:** valida host com tailscale ssh ([#46](https://github.com/danzSTK/personal-finance-backend/issues/46)) ([b5d3dce](https://github.com/danzSTK/personal-finance-backend/commit/b5d3dce086806cd70bcad5c12688c324aa844156))

## [0.1.1](https://github.com/danzSTK/personal-finance-backend/compare/v0.1.0...v0.1.1) (2026-07-22)


### Bug Fixes

* **cd:** corrige scan multi-arquitetura da imagem ([#44](https://github.com/danzSTK/personal-finance-backend/issues/44)) ([959bd9b](https://github.com/danzSTK/personal-finance-backend/commit/959bd9b7ae06564ee2dafaaa8fa15f215721e94f))

## 0.1.0 (2026-07-21)


### Features

* **.gitignore:** adicionar docker-compose.override.yml ([e11a84d](https://github.com/danzSTK/personal-finance-backend/commit/e11a84d32d31a37801a4b6295e27b453904c0a4e))
* **accounts:** adiciona saldo derivado em centavos ([7cd74d0](https://github.com/danzSTK/personal-finance-backend/commit/7cd74d07cd520f8c1ddf001c44555f92cc7939af))
* **accounts:** adiciona saldo derivado em centavos ([319e808](https://github.com/danzSTK/personal-finance-backend/commit/319e808f4e05efd2a435b44a6a77dd4871080f1d))
* **accounts:** adicionar ciclo de vida de contas e docs auth ([e62c5c6](https://github.com/danzSTK/personal-finance-backend/commit/e62c5c69d73f5b60ce1a5de8407200af67737e93))
* **accounts:** adicionar resumo de saldo agregado ([980902f](https://github.com/danzSTK/personal-finance-backend/commit/980902f24eb984731c032c70e69207fc3e342e4f))
* **accounts:** adicionar resumo de saldo agregado ([a86a1e3](https://github.com/danzSTK/personal-finance-backend/commit/a86a1e33cc7142e11e653ee127993148f5e09abd))
* **accounts:** adicionar suporte a contas padrão e eventos de usuário ([d3f9c8a](https://github.com/danzSTK/personal-finance-backend/commit/d3f9c8a5e779ab18b2edacc47cb86feb21370a35))
* **accounts:** implementar módulo de contas ([7a6f080](https://github.com/danzSTK/personal-finance-backend/commit/7a6f080a672fe145cb963bd7d50da978744e087f))
* **accounts:** tornar cash default idempotente ([a361486](https://github.com/danzSTK/personal-finance-backend/commit/a36148610abb396446982d2496543a41fc21bec7))
* **api:** adição de entidades e refatoração da configuração do banco de dados ([5bad742](https://github.com/danzSTK/personal-finance-backend/commit/5bad742e4cbd9e8b4d4cae3d5b9eef315e0c5b02))
* **api:** adição de plugins e regras ao ESLint ([dca62d3](https://github.com/danzSTK/personal-finance-backend/commit/dca62d3fdd3e9ce6247d752ae67e1f81a7f63376))
* **api:** adição de validações e melhorias nas entidades ([3580cd1](https://github.com/danzSTK/personal-finance-backend/commit/3580cd1d72abc4bd4fb627656d930711fade765e))
* **api:** adição de validações globais ([f75f1c8](https://github.com/danzSTK/personal-finance-backend/commit/f75f1c84b0bb0a69706baa2de53e15cab5081a41))
* **api:** adicionar documentação e melhorias nos endpoints ([f5d41bd](https://github.com/danzSTK/personal-finance-backend/commit/f5d41bdcd2832a2291f205f648c6e7f91719e443))
* **api:** adicionar processo de onboarding para usuários ([26ef046](https://github.com/danzSTK/personal-finance-backend/commit/26ef04680b82af92c93ed9c67cc46b5925e6e045))
* **api:** atualizar dependências do NestJS e adicionar novos pacotes ([0c3bb7b](https://github.com/danzSTK/personal-finance-backend/commit/0c3bb7b86cb6e454a069410886818d7052781352))
* **api:** implementação do módulo de usuários ([5aea23e](https://github.com/danzSTK/personal-finance-backend/commit/5aea23e5f44649e7c05c9b05aa40fd3c7e762ef6))
* **api:** implementação inicial da aplicação de finanças pessoais ([95f2e5c](https://github.com/danzSTK/personal-finance-backend/commit/95f2e5cb3d3e42b83b91f5f89cd92e22fa07006e))
* **api:** integração do módulo de usuários e melhorias nos DTOs ([1bbb3b5](https://github.com/danzSTK/personal-finance-backend/commit/1bbb3b5aff7abba6a88fe7b202245c4b07e32412))
* **api:** melhorias na entidade de transações ([601f3c3](https://github.com/danzSTK/personal-finance-backend/commit/601f3c3f52c4b303ccd47c6771838431de1b6f95))
* **api:** refatoração da configuração do banco de dados ([6743ecc](https://github.com/danzSTK/personal-finance-backend/commit/6743eccb8185bd73195c5385a32b7ef725087a9b))
* **app:** adicionar configuração SSL ao TypeORM ([572f5b1](https://github.com/danzSTK/personal-finance-backend/commit/572f5b10a7e5009dbec6473965d127a224562636))
* **app:** atualizar configuração do TypeORM e remover opção de depreciação ([da3680d](https://github.com/danzSTK/personal-finance-backend/commit/da3680d6cee703a517d8d863cc9fd268b47d5f22))
* **assets:** adicionar persistência do ciclo de vida de assets ([b290466](https://github.com/danzSTK/personal-finance-backend/commit/b2904667773b42eb1f93076607591ced53086ecd))
* **assets:** estruturar ciclo de vida e persistência de assets ([6bbe351](https://github.com/danzSTK/personal-finance-backend/commit/6bbe351bd9afeba4bfd1cf264057131c380b206f))
* **auth-provider:** implementar módulo e serviços de provedores de autenticação ([d386210](https://github.com/danzSTK/personal-finance-backend/commit/d386210dc0eb2cd041c6f2916c576cea7cb188cb))
* **auth:** Adicionada sessões localizáveis e rastreável  através de informações e base de distancia ([6c38a74](https://github.com/danzSTK/personal-finance-backend/commit/6c38a74374ecc5183a4ca90fb45624778d553241))
* **auth:** adicionar enum de provedores de autenticação e DTO de login ([de75157](https://github.com/danzSTK/personal-finance-backend/commit/de75157938dbcb0471ca176048b072dc419138a7))
* **auth:** adicionar gerenciamento de sessões e endpoints de autenticação ([234f139](https://github.com/danzSTK/personal-finance-backend/commit/234f13933889e70c857391a4b13147b0410c6caa))
* **auth:** adicionar informações da sessão ao processo de autenticação ([c14058e](https://github.com/danzSTK/personal-finance-backend/commit/c14058e4cd25fd746a0b7c60c7b031f2deede36e))
* **auth:** adicionar interface AuthRequest e melhorar o decorador CurrentUser ([1a7fcaf](https://github.com/danzSTK/personal-finance-backend/commit/1a7fcaff1870ac2ce3af9c8056be8f9372978e9f))
* **auth:** adicionar interface RefreshStrategyResponse e atualizar validação de tokens ([0952ac2](https://github.com/danzSTK/personal-finance-backend/commit/0952ac2e6e2b6749732e7a7ae994d1b1b14c72ee))
* **auth:** adicionar melhorias na autenticação e documentação da API ([9941921](https://github.com/danzSTK/personal-finance-backend/commit/994192127d66ed5ca6c0e8368f77b1a53a47af30))
* **auth:** adicionar normalização de string ao registro de usuário ([5c45b44](https://github.com/danzSTK/personal-finance-backend/commit/5c45b4459915b4bccfcb83a2f796745b734dd252))
* **auth:** adicionar novas funcionalidades e melhorias na autenticação ([c13b559](https://github.com/danzSTK/personal-finance-backend/commit/c13b559b8529dc24f5e94bbff13c732eea62d98e))
* **auth:** adicionar suporte a cookies de refresh token ([20cd090](https://github.com/danzSTK/personal-finance-backend/commit/20cd090600d1344fffe7c8a8c29fc2cfa1a17f7a))
* **auth:** adicionar suporte a refresh token e aprimorar documentação ([8581ecf](https://github.com/danzSTK/personal-finance-backend/commit/8581ecf4b24c2d1418dbcf53890fb2b348ae91eb))
* **auth:** adicionar suporte a refresh token e aprimorar documentação ([dfecb24](https://github.com/danzSTK/personal-finance-backend/commit/dfecb24fd2e276dd316634e4a2edf04c8c661a82))
* **auth:** adicionar verificação de email ([506d013](https://github.com/danzSTK/personal-finance-backend/commit/506d0138c3757e25f9ecf082cf417acf3b6d990b))
* **auth:** adicionar verificação de email ([6306018](https://github.com/danzSTK/personal-finance-backend/commit/630601849bd2c73bc3e85dc00054446dfe140d28))
* **auth:** aprimorar criação de AuthProvider e normalização de dados ([5940dc8](https://github.com/danzSTK/personal-finance-backend/commit/5940dc83a32e7ba3d83f546824c4165e746b4553))
* **auth:** aprimorar lógica de logout e validação de tokens ([1984f86](https://github.com/danzSTK/personal-finance-backend/commit/1984f86c9a64fe6816ac8d22ac1a87d629fa7425))
* **auth:** atualizar a validação do campo de e-mail no JwtPayloadDto ([b9d3511](https://github.com/danzSTK/personal-finance-backend/commit/b9d35111790e59ddf6641fdbf1802169f23dd3af))
* **auth:** atualizar lógica de busca de usuário ([da47fc0](https://github.com/danzSTK/personal-finance-backend/commit/da47fc0ed64d8eadb4903531b496bfd9e5eff175))
* **auth:** implementar autenticação com Google e melhorias no registro de usuários ([6a83016](https://github.com/danzSTK/personal-finance-backend/commit/6a8301646e9042a121f9223b8bc99125e94d3f17))
* **auth:** implementar controle de taxa para autenticação ([fa975a6](https://github.com/danzSTK/personal-finance-backend/commit/fa975a61a562f3cb562f7267bb4de31aa72047a7))
* **auth:** implementar estratégia de autenticação JWT ([02700c8](https://github.com/danzSTK/personal-finance-backend/commit/02700c842dc5935b35a7bb6fe915373cf1a32bc2))
* **auth:** implementar módulo de autenticação ([c5e415d](https://github.com/danzSTK/personal-finance-backend/commit/c5e415d52dee585ba713d99fbd2bdbff3f6e18b5))
* **auth:** implementar validação de refresh token e aprimorar gerenciamento de sessões ([c51b456](https://github.com/danzSTK/personal-finance-backend/commit/c51b45633cd1d84a6222e73535b527b0ee0e8743))
* **auth:** implementar validação de refresh token e aprimorar gerenciamento de sessões ([855219c](https://github.com/danzSTK/personal-finance-backend/commit/855219c11722051797280bbbc39038f3d98aea32))
* **auth:** melhorar tratamento de exceções e organizar imports ([039f069](https://github.com/danzSTK/personal-finance-backend/commit/039f06915da555552732cc1d98a1c409ca05d8cb))
* **auth:** migrate auth flow to cookie-based tokens ([c7aee32](https://github.com/danzSTK/personal-finance-backend/commit/c7aee323a3b5d6c6870d6005cd7d58f272509518))
* **auth:** modificar propriedades da entidade AuthProvider ([a6f1b2f](https://github.com/danzSTK/personal-finance-backend/commit/a6f1b2f94493ade2409eedd63d08da24381be795))
* **auth:** Modulo de blacklist ([b1c471f](https://github.com/danzSTK/personal-finance-backend/commit/b1c471f3122e780675998884da0c787532056002))
* **auth:** remover endpoint 'me' do AuthController e adicionar ao UsersController ([6b394c9](https://github.com/danzSTK/personal-finance-backend/commit/6b394c919c4067c309830ca1b59b1e6510cbb08c))
* **auth:** reorganizar entidades de autenticação ([e40c4d3](https://github.com/danzSTK/personal-finance-backend/commit/e40c4d3fddcc14d8a7c4075a43a4b83816df6cb4))
* **cached-user:** atualizar método de busca após salvar usuário ([d9c34da](https://github.com/danzSTK/personal-finance-backend/commit/d9c34dae0600fe498e9286fa214c2eac7adf5415))
* **categories:** implementar modulo de categorias ([35ad2f7](https://github.com/danzSTK/personal-finance-backend/commit/35ad2f74b0528628f50b4d2668947bc7f2427c4f))
* **categories:** provisionar categorias default no onboarding ([6dfe08e](https://github.com/danzSTK/personal-finance-backend/commit/6dfe08e829d9b5636277cd811fbe498376d9de4f))
* **ci:** implementar automação de CI/CD do backend ([#41](https://github.com/danzSTK/personal-finance-backend/issues/41)) ([80f837c](https://github.com/danzSTK/personal-finance-backend/commit/80f837c456c0b30235328558ef04de39459f4d22))
* **config:** adicionar arquivos de configuração do npm ([88303e7](https://github.com/danzSTK/personal-finance-backend/commit/88303e7c60f97947d8094082527702071b0a5137))
* **config:** adicionar configurações de OAuth e Redis ([657662b](https://github.com/danzSTK/personal-finance-backend/commit/657662be88e73e38559c6414a7c47c51359d7024))
* **config:** atualizar configurações do Prettier e ESLint ([b85cf0a](https://github.com/danzSTK/personal-finance-backend/commit/b85cf0a420768203604577584c8336c550414959))
* **config:** refatorar configuração de throttle ([6237c22](https://github.com/danzSTK/personal-finance-backend/commit/6237c2271c88a476f3109a1333a64a0a21af1f34))
* **config:** refatorar configuração do banco de dados ([4c3da11](https://github.com/danzSTK/personal-finance-backend/commit/4c3da11d91bc37565a6e2751a83e6b5fc01a70e7))
* **constants:** adicionar constantes de autenticação e enums ([1e135d6](https://github.com/danzSTK/personal-finance-backend/commit/1e135d67cfd5b3fdab3d7c54ef51873729f90337))
* **constants:** atualizar constantes de autenticação para usar AppStatus ([864cdef](https://github.com/danzSTK/personal-finance-backend/commit/864cdef1137b60d8c61b0e5fb79fea68076ace3a))
* criar endpoints protegidos para vincular AuthProviders (Email e Google) ([#20](https://github.com/danzSTK/personal-finance-backend/issues/20)) ([ce4e03b](https://github.com/danzSTK/personal-finance-backend/commit/ce4e03b7ae0ce08bf675b7b47a1dad75d2d1ca55))
* **data-source:** adicionar configuração SSL ao DataSource ([e0a3c8d](https://github.com/danzSTK/personal-finance-backend/commit/e0a3c8da39ce918ddf9a5772cb4735fd3e0e7636))
* **database:** atualizar comandos de migração e reorganizar imports ([f3b4beb](https://github.com/danzSTK/personal-finance-backend/commit/f3b4beb2d320cda014fa1e807d7e48f1874dafc0))
* **decorator:** adicionar decorador CurrentUser ([47860dd](https://github.com/danzSTK/personal-finance-backend/commit/47860dd1b7b2c87a517c9504ef30a18a321b760f))
* **decorator:** aprimorar o decorador CurrentSessionInfo ([4635c1a](https://github.com/danzSTK/personal-finance-backend/commit/4635c1a8696858299835162b5d97b1ff2038c614))
* **decorator:** aprimorar resolução de IP do cliente ([feb28b8](https://github.com/danzSTK/personal-finance-backend/commit/feb28b80c9b69725bec03b1002666317821b1082))
* **decorator:** aprimorar resolução de IP do cliente ([19f5b80](https://github.com/danzSTK/personal-finance-backend/commit/19f5b8069d4f7099d413e9ca65768739f5510e56))
* **dependencies:** atualizar dependências do projeto ([d049f93](https://github.com/danzSTK/personal-finance-backend/commit/d049f93b1d80785c236461fc29d24fc34dafbdcc))
* **devops:** Criado script para incialização das variáveis de ambiente em conjuto com o bitwarden. ([5a2f45f](https://github.com/danzSTK/personal-finance-backend/commit/5a2f45f6cb46117fd60a88d15a0bd9d2d141304d))
* **docker:** adicionar Dockerfile e configurar docker-compose ([6bdba03](https://github.com/danzSTK/personal-finance-backend/commit/6bdba03f3af102e5cc6783a6d4a2fb7344357ada))
* **docker:** adicionar serviço Redis ao docker-compose ([e5945cb](https://github.com/danzSTK/personal-finance-backend/commit/e5945cb035ea2ddfbb6bec297f8c3f795b766ac5))
* **docs:** adicionar guias de autenticação e deploy ([e38b9ea](https://github.com/danzSTK/personal-finance-backend/commit/e38b9ea338de9c1b369125cdda338ec2028a7f27))
* **docs:** adicionar novos arquivos de configuração e atualizar documentação ([0c98b35](https://github.com/danzSTK/personal-finance-backend/commit/0c98b35e3345cecc6549281523e8871e79956176))
* **docs:** atualizar configurações de autenticação e adicionar novo arquivo de fluxo ([609acf5](https://github.com/danzSTK/personal-finance-backend/commit/609acf52756093bb2204b2ec6843d58d4627be90))
* **docs:** atualizar workspace e adicionar categorias ([067d801](https://github.com/danzSTK/personal-finance-backend/commit/067d801d47b2d1f1dd3966428e8d50bc62ae458b))
* **enum:** adicionar enums para tipos de conta, provedores de autenticação, categorias e status de usuário ([6ae50a4](https://github.com/danzSTK/personal-finance-backend/commit/6ae50a4dd0b1526886af700b84e2715ac56eb4c4))
* **enum:** remover enums obsoletos ([db11ff1](https://github.com/danzSTK/personal-finance-backend/commit/db11ff132f67396aba6f2c2a5b160026d7f846ac))
* **env:** atualizar configuração do arquivo .env.exemple ([d1ea31f](https://github.com/danzSTK/personal-finance-backend/commit/d1ea31f2c092d1c8ed39a256e3cc8fa3f435faaf))
* **errors:** adicionar filtro global de excecoes ([dc7ec79](https://github.com/danzSTK/personal-finance-backend/commit/dc7ec79954f9b153da0fc470e9390c1d14ec526e))
* **errors:** criar erros base da plataforma ([2412a2e](https://github.com/danzSTK/personal-finance-backend/commit/2412a2ec5cbf1a71ef0560540153c2ec349c4140))
* **errors:** criar erros de username ([d30d51b](https://github.com/danzSTK/personal-finance-backend/commit/d30d51be24088b0938cd3038ad2b39d9d6b91b08))
* **errors:** migrar accounts e categories para erros da plataforma ([ba32cff](https://github.com/danzSTK/personal-finance-backend/commit/ba32cff51d36ecd099b5c909983b8b8b5f372d5c))
* **errors:** migrar auth e users para erros de aplicacao ([20c9b32](https://github.com/danzSTK/personal-finance-backend/commit/20c9b3201152eb062f9cf9cff8a68edef81df458))
* **errors:** migrar username para erro de dominio ([89907ee](https://github.com/danzSTK/personal-finance-backend/commit/89907eec22d2c826d1900ff2f79fe4108c358b61))
* **errors:** padronizar erros de validacao ([6c62d65](https://github.com/danzSTK/personal-finance-backend/commit/6c62d65a0560b7b7ac29f471b70af96a47f86657))
* **hash:** implementar serviço de hash com Bcrypt ([6de964d](https://github.com/danzSTK/personal-finance-backend/commit/6de964d275c90b6f5a1f030ac397e6605bdfe7c8))
* **health:** adicionar controle de saúde da aplicação ([34862e3](https://github.com/danzSTK/personal-finance-backend/commit/34862e3b79c3b4a1877540294b5fb01aa0b1ff2f))
* **health:** aprimorar controle de saúde e CORS ([e8da054](https://github.com/danzSTK/personal-finance-backend/commit/e8da0548c40f7c90245e229342a980350aa7d8be))
* Implementacão de configuracões de modulos e cache. ([ea3a1f4](https://github.com/danzSTK/personal-finance-backend/commit/ea3a1f45e775130d3af5092e6bd854ad4d4627a9))
* **instruções:** adicionar diretrizes para revisão de código ([58c733d](https://github.com/danzSTK/personal-finance-backend/commit/58c733de287472d2744afc4290a612c082500539))
* **jwt-refresh:** aprimorar a estratégia de validação de token ([aca9473](https://github.com/danzSTK/personal-finance-backend/commit/aca94736435c2f4487918f7b6193c7737698f808))
* **main:** aprimorar configuração de CORS e adicionar helmet ([5a316d2](https://github.com/danzSTK/personal-finance-backend/commit/5a316d25d9509d5728e683d294829c5ef0c1a899))
* **main:** atualizar configuração do NestFactory e documentação da API ([d93881c](https://github.com/danzSTK/personal-finance-backend/commit/d93881cebc20be673b650350e40340530cf21e84))
* **main:** remover uso duplicado do cookieParser ([4506ba0](https://github.com/danzSTK/personal-finance-backend/commit/4506ba09192375ba1b4c673b9647dfd8dbbbf6db))
* **migrations:** adicionar comandos de migração para produção ([af8aa5f](https://github.com/danzSTK/personal-finance-backend/commit/af8aa5fcb02f8de2485e84d87aa0378266dded3d))
* **migrations:** adicionar índice único para o campo de e-mail dos usuários ([7df9e85](https://github.com/danzSTK/personal-finance-backend/commit/7df9e85b287d145b1ed137ecaec44940bd66ddb4))
* **migrations:** adicionar migração para garantir contas de caixa únicas por usuário ([ba6e9e2](https://github.com/danzSTK/personal-finance-backend/commit/ba6e9e2ff7397e9a6da493faaee98de6c00535f7))
* **migrations:** adicionar migração para permitir nome de usuário nulo ([017c82b](https://github.com/danzSTK/personal-finance-backend/commit/017c82b6ab902f7b5927c3fb9b2c339fd0132b37))
* **migrations:** renomear coluna e adicionar campos de nome ao usuário ([3b51f74](https://github.com/danzSTK/personal-finance-backend/commit/3b51f74e03647290208be14c777000a76130985a))
* **migrations:** tornar o campo email do usuário obrigatório ([f905784](https://github.com/danzSTK/personal-finance-backend/commit/f90578457d78172577747f4eda48e1f94b4daf78))
* **nestjs-module:** adicionar estrutura e metadados para criação de módulos ([8e6da86](https://github.com/danzSTK/personal-finance-backend/commit/8e6da86d9ba6c70df723f06684e87b187abd881b))
* **notifications:** adicionar envio de email de boas-vindas ([6ba6ee3](https://github.com/danzSTK/personal-finance-backend/commit/6ba6ee3c536de6e04e6c040fc94a6d71913c8198))
* **notifications:** adicionar envio de email de boas-vindas ([fef618d](https://github.com/danzSTK/personal-finance-backend/commit/fef618dab6271e8fdeaf3e6249193637b737f243))
* **outbox:** estruturar processamento resiliente de eventos ([e08e29b](https://github.com/danzSTK/personal-finance-backend/commit/e08e29bd48071329e3a2d57a3ea568de2e6e1cb7))
* **outbox:** Implementação base inicial do outbox pattern ([beb1e12](https://github.com/danzSTK/personal-finance-backend/commit/beb1e12f5c0e925966f80daa59df920329526089))
* **package:** adicionar dependências geoip-lite e ua-parser-js ([20e1508](https://github.com/danzSTK/personal-finance-backend/commit/20e15082f7e1b1ee2a7d61aac1a58dadd769f136))
* **package:** adicionar dependências para controle de taxa ([49c23be](https://github.com/danzSTK/personal-finance-backend/commit/49c23bebc24e982ee6ee140bae720ef4c1827347))
* **package:** adicionar novas dependências ao projeto ([648cb68](https://github.com/danzSTK/personal-finance-backend/commit/648cb68d4565a65ade549b584b0ec0ad8b837ff3))
* **package:** adicionar novas dependências para melhorias ([f8b953b](https://github.com/danzSTK/personal-finance-backend/commit/f8b953b457a62afcb559bb101cc718a812483ba2))
* **package:** atualizar dependências e scripts de migração ([6cc77ac](https://github.com/danzSTK/personal-finance-backend/commit/6cc77ac91bca622f481a7a6fcf6510d76173eb4a))
* **package:** remover dependências desnecessárias ([b47ee59](https://github.com/danzSTK/personal-finance-backend/commit/b47ee59a1c23aa7bb2e5ce3a44dc06df3040d797))
* **packages:** schedule adicionado na version 6.1.3 ([490ed79](https://github.com/danzSTK/personal-finance-backend/commit/490ed795e36d1847c8a380235dbbb569560ee950))
* **platform:** adicionar provedor de emails ([ea8ce2b](https://github.com/danzSTK/personal-finance-backend/commit/ea8ce2bdf580807c3cbe6d9a41b65d63cbef5048))
* **platform:** adicionar provedor de emails ([b9015b2](https://github.com/danzSTK/personal-finance-backend/commit/b9015b273793b7f9bb7b8c485ad81aff54a291ef))
* **platform:** configurar infraestrutura bullmq ([f0aadc1](https://github.com/danzSTK/personal-finance-backend/commit/f0aadc13febb5cb58363f659c98353073eb26946))
* **platform:** configurar infraestrutura bullmq ([d9502ed](https://github.com/danzSTK/personal-finance-backend/commit/d9502edf0cedf6233660b48f777b1e36d2529853))
* **platform:** promover automação de CI/CD para produção ([18866da](https://github.com/danzSTK/personal-finance-backend/commit/18866daef127b7408ebc5cd76af40cdfd35afdaa))
* **platform:** promover automação de CI/CD para produção ([#42](https://github.com/danzSTK/personal-finance-backend/issues/42)) ([18866da](https://github.com/danzSTK/personal-finance-backend/commit/18866daef127b7408ebc5cd76af40cdfd35afdaa))
* **platform:** separar API e worker e reforçar fluxos assíncronos ([c37c03f](https://github.com/danzSTK/personal-finance-backend/commit/c37c03f836864bab7ab02751ef659404c6c4ea42))
* **plugins:** adição do plugin Templater e melhorias na interface ([2501961](https://github.com/danzSTK/personal-finance-backend/commit/250196137ff0479156fa48ac1686b7909f7e8f7e))
* **redis:** adicionar configuração do Redis ([e1b0cb5](https://github.com/danzSTK/personal-finance-backend/commit/e1b0cb55b2fce101a10ab89960cc1900dec5e92f))
* **redis:** aprimorar método get para suporte a JSON ([c9aae8a](https://github.com/danzSTK/personal-finance-backend/commit/c9aae8ab10fa7768a69dc15f2cc31446fe8085e7))
* **redis:** substituir CacheManager por RedisService ([9d2eda9](https://github.com/danzSTK/personal-finance-backend/commit/9d2eda995889f5d5625b47713cc02098a2a4055d))
* **session-tracking:** adicionar serviços de geolocalização e análise de user agent ([290bed4](https://github.com/danzSTK/personal-finance-backend/commit/290bed44d9e8864afa17bc20102964e1e30ca49a))
* **skills:** adicionar novos arquivos de configuração para ambientes de desenvolvimento e revisão de código ([0e1a41e](https://github.com/danzSTK/personal-finance-backend/commit/0e1a41eae0ac67e7ea464dcd6f6eaaf8eb189e44))
* **storage:** adicionar integração de object storage com R2 ([722960e](https://github.com/danzSTK/personal-finance-backend/commit/722960e0629aa6aee9a72df9b88bcdc299c9b7e0))
* **tests:** adicionar mapeamento de módulos e caminhos ([fe8fb3c](https://github.com/danzSTK/personal-finance-backend/commit/fe8fb3cf72d35e4ec03737fe30f510427e0634df))
* **throttle:** implementar controle de taxa na aplicação ([eef5d53](https://github.com/danzSTK/personal-finance-backend/commit/eef5d53733dfa4d4b82d367297a75fb206b9fa9a))
* **transactions:** adicionar summary tipado na listagem ([1a3ade6](https://github.com/danzSTK/personal-finance-backend/commit/1a3ade657fac36616a16ceac373299452ade6aba))
* **transactions:** adicionar summary tipado na listagem ([6b2b88b](https://github.com/danzSTK/personal-finance-backend/commit/6b2b88b4b873002a02842d44f91e9872a9e6edac))
* **transactions:** implementa core de lançamentos ([24ff56a](https://github.com/danzSTK/personal-finance-backend/commit/24ff56a6427fbbad79c56bf54a961cc115d1107e))
* **transactions:** implementa core de lançamentos ([f385ef6](https://github.com/danzSTK/personal-finance-backend/commit/f385ef6ac7216d08ec9e21406432178d8523ee2c))
* **tsconfig:** adicionar configuração de typeRoots ([29a9f8e](https://github.com/danzSTK/personal-finance-backend/commit/29a9f8e8685e534933895d6d5a3889ea4b32e7b8))
* **types:** adicionar tipos personalizados para a interface Request do Express ([77a7743](https://github.com/danzSTK/personal-finance-backend/commit/77a7743133fb01f1e9f9f400b014cacbae08527e))
* **users:** adicionar atualizacao de perfil ([c30329c](https://github.com/danzSTK/personal-finance-backend/commit/c30329cd04a4d5773f8805acd542d832f0c211ba))
* **users:** adicionar fluxo de avatar ([21d421f](https://github.com/danzSTK/personal-finance-backend/commit/21d421f0d4895c9b9f9c2fa1ad451a47212d8132))
* **users:** adicionar lógica para busca de usuário pelo nome ([f785530](https://github.com/danzSTK/personal-finance-backend/commit/f7855305f093f99369af9db6d9895179e6ae62e0))
* **users:** adicionar troca de username ([a9b2080](https://github.com/danzSTK/personal-finance-backend/commit/a9b2080b457c207925e48fac0714c7444526f6f9))
* **users:** adicionar troca de username ([d628bf2](https://github.com/danzSTK/personal-finance-backend/commit/d628bf24b68e76bad499da43b36f594b5c263da9))
* **users:** aprimorar chaves de cache para busca de usuário ([6c38a74](https://github.com/danzSTK/personal-finance-backend/commit/6c38a74374ecc5183a4ca90fb45624778d553241))
* **users:** aprimorar chaves de cache para busca de usuário ([dc0a110](https://github.com/danzSTK/personal-finance-backend/commit/dc0a1105346bfe580b7962a6471c57d90e5671cd))
* **users:** aprimorar lógica de busca de usuário ([67072d2](https://github.com/danzSTK/personal-finance-backend/commit/67072d25f1cc6a0dd014412dd86ebfa6be5b4c6e))
* **users:** Atualização do response da rota me do user profile para conter a url montada do avatar. ([289d53c](https://github.com/danzSTK/personal-finance-backend/commit/289d53c16827560153acdfbee14ff2ac60c45a7b))
* **users:** normalizar e-mail e nome de usuário nas buscas ([d5ff706](https://github.com/danzSTK/personal-finance-backend/commit/d5ff706de5f4e2d48d1b408ef135b4739537eef2))
* **users:** persistir user.created na outbox ([df8c69e](https://github.com/danzSTK/personal-finance-backend/commit/df8c69e6aad9cac165683bf09b8e891641ad74db))
* **users:** preparar domínio para atualização de avatar ([567ddc6](https://github.com/danzSTK/personal-finance-backend/commit/567ddc6d7a5487c36f6a1a018ff8cdcdd5cb4036))
* **users:** refatorar estrutura de importação e métodos do serviço de usuários ([9793bb9](https://github.com/danzSTK/personal-finance-backend/commit/9793bb9c85bb5ac7b2b973d03796585d8acbad8c))
* **users:** refatorar repositórios e entidades de usuário ([25b0caf](https://github.com/danzSTK/personal-finance-backend/commit/25b0caf1d26d5a48a7ec1387fe5d690ba8f424fd))
* **users:** verificar disponibilidade de username ([9e4ab86](https://github.com/danzSTK/personal-finance-backend/commit/9e4ab86169b218c53fd7fefc5d8c6aeac04a7cf9))


### Bug Fixes

* **app:** remover guardas de autenticação do endpoint de saúde ([d9ee391](https://github.com/danzSTK/personal-finance-backend/commit/d9ee3910c5d196a26a4eaad2750ea4b0c8369871))
* **auth:** corrigir chamada de createAuthProvider ([81a083a](https://github.com/danzSTK/personal-finance-backend/commit/81a083a9adc2a819abcce1fd761f07b3a48418ea))
* **auth:** corrigir configuração de sameSite para cookies ([5dabd15](https://github.com/danzSTK/personal-finance-backend/commit/5dabd153ccd6c79f52f1306beb7943e716dd9460))
* **auth:** liberar rotas de auth para email pendente ([81651c1](https://github.com/danzSTK/personal-finance-backend/commit/81651c16c7201a2701f8ca5919d1dd813874d889))
* **auth:** liberar rotas de auth para email pendente ([1c59b32](https://github.com/danzSTK/personal-finance-backend/commit/1c59b323b20f37067afa0d96150aba80f57c4ec4))
* **data-source:** ajustar configuração de ambiente para produção ([e5626c2](https://github.com/danzSTK/personal-finance-backend/commit/e5626c2eb01c9afb626ee2bcc3e28f72c4f2414a))
* **docker:** corrigir nome do container e adicionar healthchecks ([19c0c6d](https://github.com/danzSTK/personal-finance-backend/commit/19c0c6db6ccd479956d9124862ee3b6f278d4232))
* **events:** propagar falhas dos handlers da outbox ([015178c](https://github.com/danzSTK/personal-finance-backend/commit/015178cd16a2f8d6da8ab76dc26911c60536d8df))
* **health:** correção do módulo e controlador de saúde ([c9ab4f1](https://github.com/danzSTK/personal-finance-backend/commit/c9ab4f178127398e50d2dbe0c535da1fd46ea95c))
* **main:** corrigir chamada da função bootstrap ([29ab225](https://github.com/danzSTK/personal-finance-backend/commit/29ab2252f420a37c21981442db0a936bedcbe534))
* **notifications:** ajustar producer e falhas do welcome email ([2db8c69](https://github.com/danzSTK/personal-finance-backend/commit/2db8c69bce063961aab6ae32b3a80d6db3ae61ff))
* **notifications:** ajustar producer e falhas do welcome email ([6928bc2](https://github.com/danzSTK/personal-finance-backend/commit/6928bc27aa2acf8fb319b7ee81c2c437c53e7859))
* **notifications:** completar infraestrutura de envio de emails ([20ace12](https://github.com/danzSTK/personal-finance-backend/commit/20ace121e1cdc0326cff5eb5f5f55161434f4914))
* **notifications:** completar infraestrutura de envio de emails ([bfb0d77](https://github.com/danzSTK/personal-finance-backend/commit/bfb0d77e6fe358d68b4515bab3622bd34d58f42f))
* **notifications:** tratar falha na busca de reconciliacao ([43e04f5](https://github.com/danzSTK/personal-finance-backend/commit/43e04f51e7fc44870f10487ce86bd3ab9ccbeb82))
* **platform:** corrigir bootstrap do worker e configuração bullmq ([aa15c30](https://github.com/danzSTK/personal-finance-backend/commit/aa15c30bd4dd88974f88cc3eed764d059b2e6018))
* **platform:** limitar health checks e logs sql em produção ([5ba7c1f](https://github.com/danzSTK/personal-finance-backend/commit/5ba7c1fb74716dd31eefa6f22de63b5fcf70f570))
* **transactions:** corrigir balanço esperado da listagem ([6d12ef5](https://github.com/danzSTK/personal-finance-backend/commit/6d12ef5f3d9ae04d62db6936fcb55ad998e575bf))
* **transactions:** corrigir balanço esperado da listagem ([317953b](https://github.com/danzSTK/personal-finance-backend/commit/317953b4cd697b579fd98c4e00cb1ac2089b58f9))
* **transactions:** reforcar constraints de ajustes ([2186921](https://github.com/danzSTK/personal-finance-backend/commit/21869210dcc7c52845c38dbc9421e55da3059ab8))
* **transactions:** reforcar constraints de ajustes ([8595866](https://github.com/danzSTK/personal-finance-backend/commit/859586672c490611a6e4e314821b7a4c80f5a714))
* **users:** adicionar verificação de usuário inexistente no método findOne ([87c17f1](https://github.com/danzSTK/personal-finance-backend/commit/87c17f111b097491241a813e16bd74126a6979ed))
