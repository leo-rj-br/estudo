# 🎄 Lista colaborativa da Ceia de Natal

Site público, sem login, onde cada convidado escolhe o que vai levar.

- **Site no ar:** https://ceia-de-natal-five.vercel.app
- **Banco:** Supabase (projeto `djwznboudnumoihqakna`), com tempo real.
- **Hospedagem:** Vercel, projeto `ceia-de-natal` (time LRIBEIRO).

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | O site inteiro (HTML + CSS + JS, sem etapa de build). |
| `supabase.sql` | Tabelas, regras de acesso (RLS), gatilhos, tempo real e a lista de itens. |

## Como funciona a segurança sem login

- Cada aparelho gera um ID anônimo (guardado no `localStorage`) e o envia no
  cabeçalho `x-device-id`. O banco guarda **só o hash** (sha256) desse ID em
  `signups.device_id`, calculado pelo próprio servidor. Por isso dá para ler a
  lista inteira sem conseguir se passar por outra pessoa.
- **Remover** uma escolha: só o mesmo aparelho (o hash bate) ou o organizador.
- **Editar a observação** de uma escolha: só o mesmo aparelho, e só a coluna `observacao` (nome e item continuam travados).
- **Escolha única:** um índice único em `signups(item_id) where unico` garante
  que, se duas pessoas tocarem ao mesmo tempo, só a primeira entra. A segunda
  vê "Alguém acabou de escolher este item".
- **Organizador:** o link `?admin=TOKEN` grava o token no aparelho e limpa a URL.
  O token fica na tabela `admin_secret`, que a API pública não consegue ler.
  O token **não** está neste repositório.

## Atualizar o site

Edite `index.html` e publique de novo no projeto `ceia-de-natal` da Vercel.
Para trocar o token do organizador, rode no SQL Editor do Supabase:

```sql
delete from public.admin_secret;
insert into public.admin_secret (token) values ('NOVO-SEGREDO');
```
