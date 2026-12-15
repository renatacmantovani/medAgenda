# MedAgenda · Plano de Testes e Validação

Projeto da disciplina **Teste de Software (2026.2)**, Sistemas de Informação, UNIFACISA.

| Integrante | Matrícula |
|---|---|
| Renata Cardoso Mantovani | 2313080105 |
| Felipe Renan dos Santos Ferreira | 2313080103 |
| Mateus Patrício Vasconcelos | 2313080094 |


Este repositório reúne o sistema MedAgenda, entregue pelo professor **sem nenhuma alteração no código**, e os artefatos do trabalho de testes: plano, casos, sessões exploratórias, matriz de rastreabilidade e testes de carga e de stress com o JMeter.

---

## 1. Sobre o sistema

O MedAgenda é um sistema web de agendamento e atendimento para uma clínica com três especialidades. Ele cobre agenda de consultas, prontuário, documentos em PDF (comprovante, receita e atestado), notificações e lembretes, assistente virtual e relatórios.

- **API:** Node.js 20, Express, JWT e Mongoose (porta 3000)
- **Interface:** React 18 servido pelo Nginx (porta 8080)
- **Banco:** MongoDB 7 (porta 27017)
- **Execução:** Docker Compose, com três contêineres

Perfis de usuário: administrador, secretária (recepção), médico e paciente.

## 2. Como executar o sistema

Requisitos: Docker Desktop (ou Docker Engine com Compose).

Na pasta onde está o `docker-compose.yml`:

```bash
docker compose up -d --build
```

| Serviço | Endereço |
|---|---|
| Interface web | http://localhost:8080 |
| API | http://localhost:3000/api (verificação em `/api/saude`, deve responder 200) |
| MongoDB | localhost:27017 |

### Restaurar os dados de teste (seed)

Execute antes de cada rodada de testes manuais, de cada sessão exploratória e de cada teste do JMeter:

```bash
docker compose exec api npm run seed
```

O seed cria 3 médicos, 10 pacientes e as consultas a partir do dia em que o sistema sobe. A quantidade de consultas varia conforme o dia. Várias regras dependem de data e hora (RN07, RN08, RN10, RN11, RN12 e RN15), por isso os testes calculam as datas na execução, e não usam datas fixas.

### Contas de teste

Contas fictícias definidas pela especificação do sistema (as senhas estão na especificação do professor):

| Perfil | Conta |
|---|---|
| Administrador | admin@medagenda.dev |
| Secretária | joana.lima |
| Médicos | helena.costa, ricardo.alves, marina.duarte |
| Pacientes | ana.souza, fernanda.rocha |
| Conta desativada (só para o teste de conta desativada) | pedro.santos |

Nenhum dado real de pessoas é cadastrado. Todos os dados novos criados nos testes são fictícios.

## 3. Estrutura do repositório

```
medAgenda/
├── api/                  API (Node.js), sem alterações
├── web/                  Interface (React + Nginx), sem alterações
├── docker-compose.yml    Sobe API, interface e MongoDB
├── testes/
│   ├── casos/            Execução dos casos de teste pela API (Partes A e B)
│   └── jmeter/           Testes de carga e de stress (Parte D)
└── README.md             Este arquivo
```

A pasta `testes/casos/` contém:

| Item | Descrição |
|---|---|
| `executar_casos_teste.mjs` | Script em Node.js (sem dependências) que roda o seed e executa os casos de teste pela API |
| `evidencias_casos_teste.json` | Cada chamada feita, com horário, perfil, entrada, status HTTP e resposta, e o resultado de cada caso |
| `verificar_interface.cjs` | Verificação da interface com Playwright (CT-058 e CT-059); prints e log em `evidencias/ui/` |
| `evidencias/pdfs/` | PDFs baixados durante a execução (comprovante, receita, atestado e relatórios) |
| `evidencias/ct057_repeticao_*.json` | Cinco repetições do CT-057 (duplo clique), que depende de concorrência |

A pasta `testes/jmeter/` contém:

| Item | Descrição |
|---|---|
| `carga.jmx` | Plano do teste de carga |
| `stress.jmx` | Plano do teste de stress (6 degraus e recuperação) |
| `usuarios.csv` | 8 contas fictícias usadas pelos usuários virtuais |
| `resultados/` | Arquivos `.jtl` com todas as amostras |
| `relatorios/carga/`, `relatorios/stress/` | Relatórios HTML gerados pelo JMeter (abrir `index.html`) |
| `resultados/rodada2-14-12/`, `relatorios/stress-rodada2-14-12/` | Segunda execução do stress, com o consumo dos contêineres medido pelo `docker stats` |
| `evidencias/` | Gráfico do `docker stats` durante o stress |

## 4. O que foi entregue

O trabalho segue as quatro partes pedidas pelo professor. O detalhamento completo está no documento da entrega.

| Parte | Mínimo exigido | O que foi feito | Onde está no documento |
|---|---|---|---|
| Plano de testes (revisado da Entrega 1) | 8 seções obrigatórias e nota do que mudou | Identificação, requisitos e escopo, análise de 19 riscos (R01 a R19), abordagem, critérios de entrada, saída, suspensão e ruptura, ambiente e dados, papéis e cronograma, gestão de defeitos, documentação inicial e nota de revisão | 2.1.1 a 2.1.10 |
| A · Casos de teste | 50 casos com as 4 técnicas | 60 casos (CT-001 a CT-060): partição de equivalência, valor limite, tabela de decisão e transição de estados, mais 1 caso de carga; 31 passaram e 29 reprovaram; 29 defeitos registrados (DEF-001 a DEF-029) | 2.2 |
| B · Sessões exploratórias | 2 sessões de 45 a 60 min | SE-01 (assistente virtual, RN18) e SE-02 (relatórios e PDFs, RN14, RN16, RN17 e RN19), com charter, anotações com horário, achados e novos casos | 2.3 |
| C · Matriz de rastreabilidade | Todos os RF, RN e RNF | 15 RF, 19 RN, 7 RNF e a matriz de permissões: 42 de 42 itens cobertos (100%) | 2.4 |
| D · JMeter | 1 teste de carga e 1 de stress | Carga com 50 usuários por 5 min; stress com degraus de 50 a 800 usuários e recuperação; relatórios HTML, capacidade, ruptura, recuperação, gargalo e erros | Capítulo 3 |
| Referências e conclusão | Fontes com título e URL; parecer de liberação | Lista de referências e conclusão sobre a liberação do sistema | 2.5 |

### Técnicas de projeto de casos de teste

- **Partição de equivalência:** por exemplo, CPF do paciente (RN05) e sinais de urgência no assistente (RN18).
- **Análise de valor limite:** por exemplo, dias de atestado de 0 a 15 (RN13), antecedência de 2 h (RN08) e cancelamento de 24 h (RN12).
- **Tabela de decisão:** consulta de retorno gratuita (RN10).
- **Transição de estados:** ciclo de vida da consulta (RN11), com diagrama desenhado pelo grupo.

### Abordagem e limites

- Testes de caixa-preta, com base na especificação (RF01 a RF15, RN01 a RN19, RNF01 a RNF07 e matriz de permissões).
- **O código da aplicação não foi alterado.** Os casos reprovados foram identificados por teste estático (leitura do código) e confirmados depois por execução, em 14/12/2026, pelo script de `testes/casos/` (seção do documento 2.2.5). Cada um gerou um relatório de defeito, conforme a especificação.
- Fora do escopo: correção de defeitos, assistente com IA externa, Safari, Edge e celulares físicos, e ambiente de produção.

### Executar os casos pela API

Com o sistema no ar e Node.js 18 ou mais novo, na raiz deste repositório:

```bash
node testes/casos/executar_casos_teste.mjs --compose <pasta do docker-compose.yml>
```

O script roda o seed, executa os casos e grava `testes/casos/evidencias_casos_teste.json`. A leitura do texto dos PDFs usa Python com `pypdf` (`python -m pip install pypdf`). As datas são calculadas na hora da execução. O CT-026 e o CT-027 só rodam em horário de atendimento dos médicos e ficam como "não executado" fora dele. O CT-058 e o CT-059 (interface) são verificados por `verificar_interface.cjs` (`node testes/casos/verificar_interface.cjs <pasta de saída>`, requer `npm i playwright`) e o CT-060 é o do JMeter.

Execução de 14/12/2026, às 21h09: 41 casos passaram, 29 falharam e 3 não foram executados. Dos 29 casos reprovados na Entrega, 28 se confirmaram (27 pelo script e o CT-058 pela verificação da interface); só o CT-026 depende do horário de atendimento e não foi executado. Os casos CT-101 a CT-115 são complementares, criados a partir da leitura da especificação.

## 5. Testes de desempenho com o JMeter (Parte D)

Requisitos: Java 21, Apache JMeter 5.6.3 e o MedAgenda no ar.

**Critério de desempenho (RNF03):** p95 abaixo de 800 ms e menos de 1% de erros nas requisições de horários livres e agenda do dia, com 50 usuários simultâneos.
**Critério de ruptura:** erros acima de 5% ou p95 acima de 5 s.

Execute na pasta `testes/jmeter/`, criando antes a pasta `relatorios` se ela não existir. Rode o seed antes de cada teste e apague os arquivos de uma execução anterior.

```bash
# Teste de carga (50 usuários, ramp-up de 60 s, 300 s)
jmeter.bat -n -t carga.jmx -l resultados\carga.jtl -e -o relatorios\carga -Jjmeter.reportgenerator.overall_granularity=5000

# Teste de stress (degraus de 50, 100, 200, 400, 600 e 800 usuários, 2 min cada, e 3 min de recuperação com 50)
jmeter.bat -n -t stress.jmx -l resultados\stress.jtl -e -o relatorios\stress -Jjmeter.reportgenerator.overall_granularity=10000
```

No Windows, escreva a propriedade entre aspas (`"-Jjmeter.reportgenerator.overall_granularity=10000"`): sem as aspas, o `jmeter.bat` corta o argumento no sinal de `=` e o relatório sai com granularidade de 1 minuto. Para refazer só o relatório a partir de um `.jtl` existente, use `jmeter.bat -g resultados\stress.jtl -o relatorios\stress "-Jjmeter.reportgenerator.overall_granularity=10000"`.

No Linux ou macOS, use `jmeter` no lugar de `jmeter.bat` e `/` nos caminhos. No Windows deste trabalho não foi usada a opção `-f`, porque o JMeter não conseguiu apagar o arquivo de resultados existente.

### Resultados (execução de 13/12/2026, notebook Intel Core i5-1135G7, 8 GB de RAM, Windows 11)

| Teste | Resultado |
|---|---|
| Carga | 6.734 requisições, 0 erros; p95 de 18 ms (horários livres) e 14 ms (agenda do dia): RNF03 atendido |
| Stress | 109.755 requisições e 131 falhas (0,12%); capacidade de 600 usuários nas rotas de leitura; com 800 usuários o RNF03 deixou de ser atendido |
| Ruptura | Pelo critério do plano, não foi atingida (erro máximo de 0,41%); só o login passou de 5 s, a partir de 400 usuários |
| Recuperação | Com 50 usuários, o p95 voltou para 13 e 10 ms, sem erros |
| Gargalo (hipótese) | Login: verificação de senha com bcryptjs em um único processo Node.js |

### Segunda execução do stress (14/12/2026, notebook Ryzen 7 7735HS, 20 GB de RAM, Windows 11)

O mesmo `stress.jmx`, sem alterações, com o consumo dos contêineres coletado pelo `docker stats` a cada 2 segundos (`resultados/rodada2-14-12/docker_stats.csv`).

| Item | Resultado |
|---|---|
| Total | 101.760 requisições e 797 falhas (0,78%) |
| Rotas 05 e 06 (RNF03) | p95 abaixo de 800 ms até 600 usuários; em 800 usuários, p95 de 3,2 s e 2,9% de erros |
| Login | p95 de 9 s com 400 usuários, 24 s com 600 e 30 s com 800 (11,6% de erros) |
| CPU da API | Chega a cerca de 110% a 115% (um processo Node.js) a partir de 400 usuários e fica nesse valor até o fim do degrau de 800 |
| Memória | No máximo 273 MiB na API e 271 MiB no MongoDB |
| Recuperação | Com 50 usuários, p95 de 11 ms nas rotas 05 e 06 e nenhum erro |

Nesta máquina o p95 geral do degrau de 800 usuários passou de 5 s, o que atinge o critério de ruptura do plano; na execução de 13/12 ele não foi atingido. Os números dependem da máquina.

Os números dependem da máquina. A análise completa, a tabela por degrau e os gráficos estão no capítulo 3 do documento.

## 6. Regras seguidas no trabalho

- O sistema foi testado como entregue pelo professor: nenhum arquivo de `api/` ou `web/` foi alterado.
- Somente dados fictícios.
- O JMeter foi executado apenas contra o MedAgenda local, com o seed antes de cada execução.
- Datas e horários de cada execução estão registrados no documento, no horário de Brasília.
- Todo defeito encontrado foi registrado no modelo de relatório de defeito (seção 2.1.8 do documento).

## 7. Referências

Lista completa, com título e URL, na seção 2.5.1 do documento. 
As principais: ISO/IEC/IEEE 29119, ISTQB, WCAG 2.1, LGPD (Lei 13.709/2018), documentação do Apache JMeter e do Docker Compose.
