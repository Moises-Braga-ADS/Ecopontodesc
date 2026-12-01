# 🌱 EcoPontoDesc — Descarte Consciente

Aplicação web educativa e baseada em conhecimento para orientar o preparo seguro de resíduos, localizar pontos de coleta e incentivar a participação cidadã alinhada ao **ODS 12 (Consumo e Produção Responsáveis)** e à curricularização da extensão universitária na **FMU** (Resolução CNE/CES nº 7/2018).

- **Aplicação online:** https://moises-braga-ads.github.io/Ecopontodesc/
- **Repositório:** https://github.com/Moises-Braga-ADS/Ecopontodesc

## Sobre o Projeto de Extensão

O **EcoPointDesc** (*Ecologia + Ponto + Descarte*) conecta os conhecimentos do curso de **Análise e Desenvolvimento de Sistemas (ADS)** às demandas socioambientais da comunidade, promovendo educação ambiental, prevenção à contaminação e apoio à economia circular.

## Principais Funcionalidades

- **Busca de pontos por CEP ou GPS:** inicia sem pontos exibidos até o usuário informar o CEP ou ativar o GPS, calculando distância e filtrando locais compatíveis com a categoria escolhida.
- **Base de conhecimento e Zelador da Ecologia:** orienta como preparar materiais (eletrônicos, pilhas e baterias, óleo de cozinha, móveis e entulho, recicláveis) com alertas de segurança e boas práticas.
- **Quiz Ecológico Inteligente e Recomendação Contextual:** cruza a categoria selecionada e as respostas do usuário para exibir recomendações contextuais e registrar métricas de visualização e clique via RPC no Supabase.
- **Identificação, níveis e conformidade com a LGPD:** aplica minimização de dados, registro local de visitas, níveis de engajamento e controles de exportar JSON, limpar histórico e excluir dados.
- **Resiliência e nuvem:** utiliza React, TypeScript e Vite com integração ao Supabase (PostgreSQL, RLS e RPCs) e *fallback* local no navegador para funcionar mesmo sem rede ou banco ativo.

## Tecnologias Utilizadas

- **Front-end:** React, TypeScript e Vite (`base: '/Ecopontodesc/'`)
- **Banco de dados e autenticação:** Supabase (PostgreSQL, Row Level Security, RPCs e Auth)
- **Deploy contínuo:** GitHub Actions e GitHub Pages

## Autor e Contexto Acadêmico

Desenvolvido por **Moisés Braga** no âmbito das **Atividades Extensionistas Curriculares** do curso de **Análise e Desenvolvimento de Sistemas — FMU**.
