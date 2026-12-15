# Rodada complementar do teste de stress, 14/12/2026 (19:22:14 a 19:37:27)

Executada por Felipe Renan, com o `stress.jmx` original (sem alterações), JMeter 5.6.3, Java 21, seed limpo antes de iniciar.
Máquina: AMD Ryzen 7 7735HS, 20 GB de RAM, Windows 11, Docker Desktop. `docker stats` coletado a cada ~2 s (docker_stats.csv).

Total: 101.760 requisições, 797 falhas (0,78%).

| Degrau | Requisições 05+06: p95 | Erros (05+06) | Login: p95 | Erros (login) | CPU máx. da api |
|---|---|---|---|---|---|
| 50 | 49 ms | 0% | 1.215 ms | 0% | 151% |
| 100 | 62 ms | 0% | 191 ms | 0% | 72% |
| 200 | 89 ms | 0% | 506 ms | 0% | 102% |
| 400 | 425 ms | 0% | 8.978 ms | 0% | 115% |
| 600 | 677 ms | 0% | 23.981 ms | 0% | 114% |
| 800 | 3.169 ms | 2,89% | 30.009 ms | 11,56% | 112% |
| Recuperação (50) | 11 ms | 0% | n/d | 0% | 23% |

Observações: a CPU da API fica travada em ~110 a 115% (um processo Node) a partir do degrau de 400, o que sustenta a hipótese do login (bcryptjs) como gargalo.
Nesta rodada o p95 geral do degrau de 800 (5,9 s) passou de 5 s, então o critério de ruptura do plano foi atingido; na rodada de 13/12 (Renata) não foi.
