---
area: platform
feature: database-availability
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/36
related:
  - ./requirements.md
  - ./design.md
---

# Decisions - Indisponibilidade De Dependências

## DEC-001 - Worker É A Fonte Única Do Alerta De Dependência

Status: accepted

A API responde `503` sem alerta; o monitor do worker emite um `CRITICAL` na queda e
um `RESOLVED` na volta. Se o próprio worker morrer, quem avisa é o heartbeat
externo (danfy-infra). Evita um alerta por rota e mensagens que não dizem a causa.

## DEC-002 - Histerese 3/2 Com Sonda Dedicada A Cada 15 s

Status: accepted

Sonda leve e dedicada em vez de inferir só pelos erros das requisições: a API pode
estar sem tráfego e o worker precisa de estado confiável para os pollers. Em
produção o TypeORM só registra erros, então a sonda não gera log em sucesso.
3 falhas para DOWN e 2 sucessos para UP evitam alertas por oscilação curta.

## DEC-003 - Sem Circuit Breaker Genérico No Banco

Status: accepted

Quase toda rota usa o banco; um breaker nele seria um breaker da API inteira e,
com pouco tráfego, demoraria a abrir. O timeout de conexão de 5 s limita a espera
e o estado do monitor resolve os pollers. `@nestjs/resilience` 1.0.0 exige Nest 12
e mantém estado por processo; não adotado.

## DEC-004 - Readiness Continua Pública, Com Cache E Corpo Mínimo

Status: accepted

O CD valida a readiness pela URL pública e o heartbeat chama a cada minuto.
Restringir à rede interna quebraria o CD. O cache de 5 s com chamada única limita
o custo a uma verificação real por janela, e o corpo só informa `up`/`down` por
componente.

## DEC-005 - `57014` Continua 500 Com Alerta

Status: accepted

Query cancelada por `statement_timeout` indica consulta lenta ou bug, não queda do
banco; merece alerta por rota.

## DEC-007 - Classificador Agnóstico À Origem

Status: accepted

`timeout exceeded when trying to connect` também ocorre com o pool da API
saturado, e `ECONNRESET` pode vir de um cliente que abortou. Nesses casos a API
responde `503` sem alerta enquanto o monitor do worker mostra o PostgreSQL
saudável; o sinal restante é a readiness `503`, que o heartbeat externo detecta.
Aceito porque saturação do pool e queda do banco pedem a mesma resposta ao
cliente (tentar de novo), e um alerta por rota nesses casos voltaria a inundar o
canal.

## DEC-006 - Stack De Métricas Adiada

Status: accepted

postgres_exporter, node_exporter, VictoriaMetrics e vmalert cabem na VM, mas o custo
é manutenção e contraria a decisão V1 sem Prometheus. Reavaliar com usuários
pagantes ou junto dos backups (#151).
