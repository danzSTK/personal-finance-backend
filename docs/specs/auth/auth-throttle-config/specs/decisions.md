---
area: auth
feature: auth-throttle-config
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/183
related:
  - ./requirements.md
  - ./design.md
---

# Decisions - Limites De Autenticação Configuráveis

## DEC-001 - Tornar As Variáveis Efetivas Em Vez De Removê-las

Status: accepted

A issue permitia remover `THROTTLE_AUTH_*` ou torná-las efetivas. Operar limites de login e
cadastro sem redeploy de código é útil (ajuste sob ataque, ambientes de teste), e as variáveis
já estavam documentadas e validadas. Os defaults continuam sendo os valores anteriores.

## DEC-002 - Guard Estendido Com Decorator De Perfil

Status: accepted

`@Throttle` do `@nestjs/throttler` aceita funções, mas elas não têm injeção de dependência, e
ler `process.env` no controller é proibido. Um `AuthThrottlerGuard` que estende
`ThrottlerGuard` recebe `throttleConfig` por DI e só sobrescreve `handleRequest` para rotas
marcadas com `@AuthThrottle(perfil)`. Mantém a ordem global de guards, o storage Redis e a
chave do contador. Alternativas descartadas: múltiplos throttlers nomeados (contariam todas as
rotas) e `Resolvable` com acesso global à configuração (estado fora do container).

## DEC-003 - Defaults Em Um Só Lugar

Status: accepted

`AUTH_CONSTANTS.throttles` permanece como única fonte dos padrões; `throttle.config.ts` os usa
somente quando a variável está **ausente**. O Joi (`throttle-env.schema.ts`) não define default
para evitar um segundo conjunto de literais e rejeita no boot qualquer valor presente que não seja
inteiro positivo (`0`, `-1`, `1.5`, `abc`, vazio). Não há fallback silencioso para valor inválido:
um erro de digitação derruba o boot em vez de afrouxar ou apertar o limite sem aviso.

## DEC-004 - Sobrescrever `X-Forwarded-For` No Proxy Da API

Status: accepted

Com `trust proxy = 1` a API usa a última entrada de `X-Forwarded-For`. O proxy imediatamente à
frente deve sobrescrever o header com o IP do cliente (`$remote_addr`), restaurado por `real_ip`
quando há CDN/proxy antes dele. `$proxy_add_x_forwarded_for` sem `real_ip` é incorreto atrás de CDN.
`trust proxy` não muda; a produção segue o desenho no repositório privado `danfy-infra`.
