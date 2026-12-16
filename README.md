# Ministério de Intercessão — CEM Florianópolis

Espaço onde as pessoas podem fazer seus pedidos de oração, e onde o
Ministério de Intercessão da CEM Florianópolis ora por elas.

Site premium, responsivo, leve e rápido, para celular e computador, com:

- **Pedido de Oração** — qualquer pessoa envia; para todo mundo aparece só
  a categoria e o motivo geral, sem nome e sem detalhes (ex.: "Saúde —
  saúde da minha filha"). Nome e detalhes ficam reservados aos
  intercessores e administradores, que oram pelos pedidos em área privada.
- **Escalas de Intercessão** — escala do grupo com data, horário, local,
  foco de oração e quem está escalado, mais os membros do grupo.
- **Horários de Culto** e **Programação** (vigílias, campanhas, eventos).

Repositório: `Deboshionkio/ministerio-de-intercessao-cem-florianopolis`
(branch `main`, público).
Link esperado na Vercel:
<https://ministerio-de-intercessao-cem-florianopolis.vercel.app>

## Como publicar na Vercel (passo a passo)

1. **Importar o repositório**
   Na Vercel: **Add New → Project**, importe
   `ministerio-de-intercessao-cem-florianopolis`. O framework detectado é
   **Vite** e a pasta raiz é a própria raiz do repositório. Clique em
   **Deploy** (a primeira publicação pode mostrar aviso de banco de dados;
   é normal, os próximos passos resolvem).

2. **Conectar o banco de dados gratuito**
   No projeto da Vercel, abra **Storage → Create Database → Neon
   (Postgres)**, no plano gratuito, e conecte ao projeto. Isso cria
   sozinho a variável `DATABASE_URL`. É nesse banco que ficam pedidos,
   escalas, membros, cultos e programação — sem ele o site não salva nada.

3. **Criar o código de configuração do administrador**
   Em **Settings → Environment Variables**, crie:
   - Nome: `ADMIN_SETUP_CODE`
   - Valor: uma frase de pelo menos 8 caracteres, inventada por você e
     guardada só com você (não é o PIN do site; é a chave que protege a
     criação do primeiro administrador, para ninguém tomar o site antes).

4. **Publicar de novo**
   Em **Deployments**, abra o menu do último deploy e clique em
   **Redeploy**, para o site enxergar o banco e a variável nova.

5. **Primeira abertura**
   Abra o link do site, toque em **Administrador** e crie o primeiro
   administrador: seu nome, um PIN de pelo menos 8 caracteres e o código
   de configuração do passo 3. Depois, ainda como administrador:
   - crie o **código dos intercessores** e compartilhe só com o grupo;
   - cadastre os **membros** do Ministério de Intercessão;
   - monte as **escalas**, os **horários de culto** e a **programação**.

   Os intercessores entram com o nome cadastrado (membro do grupo ou
   pessoa da escala) e o código dos intercessores para ver os pedidos
   completos e tocar em "Estou orando".

Conferência rápida: abrir `…/api/actions` no navegador mostra se o banco
e o código de configuração já estão ligados (`databaseConfigured` e
`setupCodeConfigured` como `true`).

## Privacidade e segurança

- Pedidos de oração **não são públicos**: nome e detalhes só aparecem
  para administradores e intercessores identificados. O servidor confere
  isso antes de entregar qualquer pedido.
- Telefone, aniversário e observações dos membros só aparecem para o
  administrador.
- PIN e código dos intercessores ficam guardados com hash forte
  (scrypt), e tentativas repetidas de adivinhar travam o acesso por
  15 minutos.
- Este repositório é **público**: nunca coloque PIN, código dos
  intercessores, `ADMIN_SETUP_CODE` nem `DATABASE_URL` no código ou em
  arquivos. Eles vivem só nas variáveis de ambiente da Vercel.

## Estrutura

- `index.html`, `src/` — o site (React + Vite + Tailwind), responsivo.
- `api/actions.js` — função serverless da Vercel com todas as ações
  (pedidos, escalas, membros, cultos, programação, administrador).
  As tabelas são criadas sozinhas na primeira chamada.
- `vercel.json` — build e cabeçalhos de segurança/cache.
- `.env.example` — só os nomes das variáveis, sem valores.

Para rodar no computador: `npm install` e `npm run build` conferem a
compilação; para testar com a API e o banco, use `vercel dev` com as
variáveis configuradas.

O site começa vazio, sem nada inventado: pedidos e escalas nascem do uso
real do ministério. Os dados da versão dentro do Muse não vêm
automaticamente para cá; o cadastro começa nesta versão pública.
