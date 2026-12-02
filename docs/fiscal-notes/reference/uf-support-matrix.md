---
area: fiscal-notes
type: reference
status: current
last_reviewed: 2026-12-01
related:
  - ../concepts/input-and-provider-strategy.md
  - ../decisions/sefaz-br-relay-architecture.md
  - ./sefaz-relay-contract-and-operations.md
  - ./http-and-error-contracts.md
  - ../README.md
---

# Matriz de Suporte por UF

Registro vivo da situação das 27 UFs para consulta de **NFC-e (modelo `65`, produção)**. A UF é derivada dos 2 primeiros dígitos da chave de acesso (código IBGE). Esta página só afirma o que foi verificado com amostras reais; qualquer UF sem verificação permanece como **Não verificada** — não presuma o comportamento do portal de uma UF pelo de outra.

## Tiers

Os tiers classificam **como** uma UF pode ser consumida de forma automática, segura e sem CAPTCHA a partir da infraestrutura da Danfy (VPS em Ashburn/EUA, com saída opcional pelo SEFAZ BR Relay em São Paulo).

| Tier | Critério | Transporte em produção | Exemplo |
| --- | --- | --- | --- |
| **A** | Endpoint server-side estruturado (JSON/XML), sem CAPTCHA, que responde a partir da VPS **e** do Brasil, sem token vinculado a navegador | Relay BR recomendado por padrão de arquitetura, mas não necessário para funcionar | — (nenhuma UF classificada até agora) |
| **B** | Endpoint server-side sem CAPTCHA que responde a partir da VPS e do Brasil, porém com HTML a ser extraído ou risco aceito de bloqueio geográfico futuro | Relay BR (blindagem e menor latência) | CE (`23`) |
| **C** | Endpoint server-side sem CAPTCHA que **só responde a partir de IP brasileiro** (bloqueio geográfico/WAF para IP estrangeiro) | Relay BR **obrigatório** | PI (`22`) |
| **D** | Exige resolver CAPTCHA/desafio anti-bot, depende de sessão/token de navegador, ou não há endpoint server-side utilizável | Fora de escopo: não integrar | MG (`31`) |

> [!NOTE]
> A especificação inicial descreveu o PI como "C/B". Esta matriz adota **C**, pois o critério decisivo em produção é o bloqueio da VPS: sem o relay a UF não funciona. A distinção A × B é, por ora, apenas de risco/formato e será refinada quando houver mais UFs.

Regra inegociável: **nunca** resolver, contornar ou "esperar" um CAPTCHA/desafio anti-bot no servidor. UF com esse comportamento é Tier D até que o portal ofereça um caminho sem desafio.

## Protocolo de Diagnóstico

Use para classificar uma nova UF antes de implementar provider. Registre o resultado (tier, evidências, datas) nesta página.

1. **Coleta de amostra:** obtenha, de uma compra real recente, a **chave de 44 dígitos** e o **QR Code completo** (URL do cupom). Não use chaves de terceiros nem registre dados do consumidor.
2. **Chave pura × QR Code:** verifique se a consulta funciona só com a chave (como no PI) ou se precisa de parâmetros do QR Code (hash/CSC, como no CE v2). Isso define o canal (`qrcode_v2`, `qrcode_v3` ou `key_lookup`) e os campos do payload.
3. **Teste a partir do Brasil:** de uma rede brasileira (PC local), capture a chamada que o portal público faz (ferramentas de rede do navegador) e reproduza-a por HTTP simples, sem navegador. Anote método, URL, headers necessários, formato (JSON/HTML), tamanho e latência.
4. **Verificação de CAPTCHA/anti-bot:** confirme que a resposta chega **sem** resolver desafio no cliente (sem token de CAPTCHA, sem cookie de sessão de navegador). Se houver, a UF é **Tier D**; encerre o diagnóstico.
5. **Teste a partir de São Paulo (Relay/`gru1`):** repita o passo 3 saindo da Vercel `gru1` (por exemplo, com uma função temporária fora da produção ou pelo relay após adicionar a UF a um ambiente de teste). Compare status e latência.
6. **Teste a partir da VPS (EUA):** repita a partir de `danfy-oracle-machine`. Conexão encerrada/`403` apenas nesse ponto indica bloqueio geográfico → **Tier C**; funcionamento em ambos → **Tier A/B**.
7. **Casos de borda:** nota inexistente (chave mod-11 válida, mas inexistente — qual status/corpo?), nota cancelada/denegada, nota com desconto/quantidade fracionada, resposta grande (> 1 MiB), troco ausente.
8. **PII:** identifique blocos com dados do consumidor ou texto livre com dados de terceiros (atendente, observações). O parser deve ler **apenas** campos estruturados necessários e descartar o resto.
9. **Classificação e registro:** atribua o Tier, atualize a tabela abaixo (status, canal, transporte, observações com data da verificação) e, se Tier A–C, siga [Adicionar uma Nova UF](./sefaz-relay-contract-and-operations.md#8-adicionar-uma-nova-uf).

A priorização de novas UFs deve considerar a métrica `fiscal_notes.unsupported_uf.total{uf}` (contador Zero-PII, incrementado a cada chave válida de UF sem provider; só o código IBGE de 2 dígitos é rotulado).

## Tabela das 27 UFs

Legenda de status: ✅ Suportada · ⬜ Não verificada · ⛔ Fora de escopo (Tier D). Evidências de CE e PI vêm de testes manuais realizados antes da especificação da Issue `#147`.

| IBGE | UF | Estado | Status | Tier | Canal | Relay BR | Observações |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `11` | RO | Rondônia | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="11"}` |
| `12` | AC | Acre | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="12"}` |
| `13` | AM | Amazonas | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="13"}` |
| `14` | RR | Roraima | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="14"}` |
| `15` | PA | Pará | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="15"}` |
| `16` | AP | Amapá | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="16"}` |
| `17` | TO | Tocantins | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="17"}` |
| `21` | MA | Maranhão | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="21"}` |
| `22` | PI | Piauí | ✅ Suportada | C | `key_lookup` (chave de 44 dígitos) | **Obrigatório** em produção | `SefazPiProvider` (JSON, `sefaz-pi-json-v1`). Sem CAPTCHA no servidor; conexão a partir da VPS (EUA) encerrada pelo WAF; via `gru1` ≈ 432 ms |
| `23` | CE | Ceará | ✅ Suportada | B | `qrcode_v2`/`qrcode_v3` (QR Code ou chave) | Relay BR em produção (opcional tecnicamente) | `SefazCeProvider` (HTML). Testes manuais: direto da VPS ≈ 978 ms; via `gru1` ≈ 264 ms |
| `24` | RN | Rio Grande do Norte | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="24"}` |
| `25` | PB | Paraíba | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="25"}` |
| `26` | PE | Pernambuco | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="26"}` |
| `27` | AL | Alagoas | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="27"}` |
| `28` | SE | Sergipe | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="28"}` |
| `29` | BA | Bahia | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="29"}` |
| `31` | MG | Minas Gerais | ⛔ Fora de escopo | D | — | Não aplicável (bloqueado por CAPTCHA) | Verificada em 2026-12-01 (Brasil e VPS EUA): portal JSF/PrimeFaces (portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml e consultaarg.xhtml) exige desafio Cloudflare Turnstile/reCAPTCHA antes de exibir os dados em QR v2, QR v3 e consulta por chave; sem endpoint server-side aberto. Demanda observável por `fiscal_notes.unsupported_uf.total{uf="31"}`. |
| `32` | ES | Espírito Santo | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="32"}` |
| `33` | RJ | Rio de Janeiro | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="33"}` |
| `35` | SP | São Paulo | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="35"}` |
| `41` | PR | Paraná | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="41"}` |
| `42` | SC | Santa Catarina | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="42"}` |
| `43` | RS | Rio Grande do Sul | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="43"}` |
| `50` | MS | Mato Grosso do Sul | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="50"}` |
| `51` | MT | Mato Grosso | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="51"}` |
| `52` | GO | Goiás | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="52"}` |
| `53` | DF | Distrito Federal | ⬜ Não verificada | — | — | — | Sem amostra real coletada; demanda observável por `fiscal_notes.unsupported_uf.total{uf="53"}` |

## Quando atualizar

Atualize esta página quando uma UF for verificada, reclassificada ou passar a ser suportada, e sempre que a evidência de uma UF existente mudar (ex.: um portal passar a bloquear IPs estrangeiros ou introduzir CAPTCHA — nesse caso reclassifique e registre a data).
